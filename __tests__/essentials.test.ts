import { NextRequest } from "next/server";
import { call, prisma, seedWorld, signInAs } from "./helpers";
import * as search from "@/app/api/search/route";
import * as timeline from "@/app/api/timeline/route";
import * as exportRoute from "@/app/api/export/[entity]/route";
import * as importClients from "@/app/api/import/clients/route";
import * as retainers from "@/app/api/revenue/retainers/route";
import * as revenue from "@/app/api/revenue/route";
import * as reports from "@/app/api/reports/route";
import * as deals from "@/app/api/deals/route";
import * as dealById from "@/app/api/deals/[id]/route";
import * as activities from "@/app/api/activities/route";
import { csvCell, parseCsv, rowsToObjects, toCsv } from "@/lib/csv";

let w: Awaited<ReturnType<typeof seedWorld>>;
beforeEach(async () => { w = await seedWorld(); signInAs(w.admin); });
afterAll(async () => { await prisma.$disconnect(); });

const q = (h: Function, url: string, params: Record<string, string> = {}) => call(h, { url: "http://localhost" + url, params });
async function text(h: Function, url: string, params: Record<string, string> = {}) {
  const res: Response = await h(new NextRequest("http://localhost" + url), { params });
  return { status: res.status, body: await res.text(), type: res.headers.get("content-type") };
}
const setStage = (id: string, stage: string) => call(dealById.PUT, { method: "PUT", params: { id }, body: { stage } });
const imp = (rows: any[], dryRun = false) => call(importClients.POST, { method: "POST", body: { rows, dryRun } });

describe("csv helpers", () => {
  it("round-trips quotes, commas and newlines", () => {
    const csv = toCsv(["a", "b"], [['He said "hi", ok', "line1\nline2"], [12.5, null]]);
    expect(parseCsv(csv)).toEqual([["a", "b"], ['He said "hi", ok', "line1\nline2"], ["12.5", ""]]);
  });
  it("neutralises spreadsheet formulas in text but not numbers", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell(-5)).toBe("-5");
  });
  it("handles BOM, CRLF and blank lines; normalises headers", () => {
    const rows = rowsToObjects(parseCsv("﻿Name,Contact Email\r\nAcme, a@acme.test \r\n\r\n,\r\n"));
    expect(rows).toEqual([{ name: "Acme", contactemail: "a@acme.test" }]);
  });
});

describe("global search", () => {
  it("admin finds deals, clients, contacts, leads and partners", async () => {
    await prisma.lead.create({ data: { partnerId: w.partner1.id, companyName: "Client Alpha Lead" } });
    const r = await q(search.GET, "/api/search?q=client");
    expect(r.status).toBe(200);
    expect(r.data.clients.map((c: any) => c.name)).toEqual(["Client A", "Client B"]);
    expect(r.data.leads).toHaveLength(1);
    expect((await q(search.GET, "/api/search?q=alice")).data.contacts[0].client.name).toBe("Client A");
    expect((await q(search.GET, "/api/search?q=partner one")).data.partners).toHaveLength(1);
  });

  it("is case-insensitive and ignores one-letter queries", async () => {
    expect((await q(search.GET, "/api/search?q=REP1")).data.deals).toHaveLength(1);
    expect((await q(search.GET, "/api/search?q=c")).data.clients).toHaveLength(0);
  });

  it("a rep only finds their own deals and no leads or partners", async () => {
    signInAs(w.rep1);
    const r = await q(search.GET, "/api/search?q=deal");
    expect(r.data.deals.map((d: any) => d.id)).toEqual([w.dealRep1.id]);
    expect((await q(search.GET, "/api/search?q=partner")).data.partners).toEqual([]);
    await prisma.lead.create({ data: { partnerId: w.partner1.id, companyName: "Secret Lead" } });
    expect((await q(search.GET, "/api/search?q=secret")).data.leads).toEqual([]);
  });

  it("a partner only finds their own deals, clients and leads, never contacts", async () => {
    await prisma.lead.create({ data: { partnerId: w.partner2.id, companyName: "Other Partner Lead" } });
    signInAs(w.p1User);
    const r = await q(search.GET, "/api/search?q=client");
    expect(r.data.clients.map((c: any) => c.name)).toEqual(["Client A"]);
    expect((await q(search.GET, "/api/search?q=deal")).data.deals.map((d: any) => d.id)).toEqual([w.dealRep1.id]);
    expect((await q(search.GET, "/api/search?q=alice")).data.contacts).toEqual([]);
    expect((await q(search.GET, "/api/search?q=other partner")).data.leads).toEqual([]);
  });

  it("requires sign-in", async () => {
    signInAs(null);
    expect((await q(search.GET, "/api/search?q=client")).status).toBe(401);
  });
});

describe("stage history and timeline", () => {
  it("logs who moved a deal and when; Lost stamps lostAt and leaving Lost clears it", async () => {
    signInAs(w.rep1);
    await setStage(w.dealRep1.id, "PROPOSAL");
    await setStage(w.dealRep1.id, "LOST");
    let d = await prisma.deal.findUniqueOrThrow({ where: { id: w.dealRep1.id } });
    expect(d.lostAt).not.toBeNull();
    await setStage(w.dealRep1.id, "NEGOTIATION");
    d = await prisma.deal.findUniqueOrThrow({ where: { id: w.dealRep1.id } });
    expect(d.lostAt).toBeNull();
    const acts = await prisma.activity.findMany({ where: { dealId: w.dealRep1.id, type: "STAGE_CHANGE" }, orderBy: { createdAt: "asc" } });
    expect(acts.map((a) => a.notes)).toEqual(["Moved from Lead to Proposal", "Moved from Proposal to Lost", "Moved from Lost to Negotiation"]);
    expect(acts.every((a) => a.userId === w.rep1.id)).toBe(true);
  });

  it("users can't forge a stage-change entry", async () => {
    const r = await call(activities.POST, { method: "POST", body: { dealId: w.dealRep1.id, type: "STAGE_CHANGE", notes: "Moved to Won" } });
    expect(r.status).toBe(400);
  });

  it("deal timeline merges activities, tasks, commissions and the lead, newest first", async () => {
    await prisma.lead.create({ data: { partnerId: w.partner1.id, companyName: "X", status: "ACCEPTED", dealId: w.dealRep1.id, reviewedAt: new Date(), reviewedById: w.admin.id } });
    await call(activities.POST, { method: "POST", body: { dealId: w.dealRep1.id, type: "CALL", notes: "Intro call" } });
    const r = await q(timeline.GET, `/api/timeline?dealId=${w.dealRep1.id}`);
    expect(r.status).toBe(200);
    const kinds = r.data.map((e: any) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["activity", "task", "commission", "lead"]));
    const times = r.data.map((e: any) => new Date(e.at).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(r.data.find((e: any) => e.kind === "activity").by).toBe("Admin");
  });

  it("client timeline: a rep sees only their own deals' events; revenue is admin-only", async () => {
    await prisma.deal.create({ data: { name: "Rep2 on A", clientId: w.clientA.id, salesRepId: w.rep2.id, activities: { create: { type: "NOTE", notes: "rep2 private", userId: w.rep2.id } } } });
    await prisma.revenueEntry.create({ data: { year: 2026, month: 1, amount: 900, clientId: w.clientA.id } });
    const asAdmin = await q(timeline.GET, `/api/timeline?clientId=${w.clientA.id}`);
    expect(asAdmin.data.some((e: any) => e.text === "rep2 private")).toBe(true);
    expect(asAdmin.data.some((e: any) => e.kind === "revenue")).toBe(true);
    signInAs(w.rep1);
    const asRep = await q(timeline.GET, `/api/timeline?clientId=${w.clientA.id}`);
    expect(asRep.status).toBe(200);
    expect(asRep.data.some((e: any) => e.text === "rep2 private")).toBe(false);
    expect(asRep.data.some((e: any) => e.kind === "revenue")).toBe(false);
  });

  it("other reps' deals, partners and bad input are refused", async () => {
    signInAs(w.rep2);
    expect((await q(timeline.GET, `/api/timeline?dealId=${w.dealRep1.id}`)).status).toBe(404);
    signInAs(w.p1User);
    expect((await q(timeline.GET, `/api/timeline?dealId=${w.dealRep1.id}`)).status).toBe(403);
    signInAs(w.admin);
    expect((await q(timeline.GET, `/api/timeline`)).status).toBe(400);
    expect((await q(timeline.GET, `/api/timeline?clientId=nope`)).status).toBe(404);
  });

  it("partners viewing a deal don't get internal notes, activities or tasks", async () => {
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { notes: "internal: margin is thin" } });
    signInAs(w.p1User);
    const r = await call(dealById.GET, { params: { id: w.dealRep1.id } });
    expect(r.status).toBe(200);
    expect(r.data.notes).toBeUndefined();
    expect(r.data.activities).toBeUndefined();
    expect(r.data.tasks).toBeUndefined();
    expect(JSON.stringify(r.data)).not.toContain("margin");
  });
});

describe("CSV export", () => {
  it("staff export clients and contacts; partners can't", async () => {
    const c = await text(exportRoute.GET, "/api/export/clients", { entity: "clients" });
    expect(c.status).toBe(200);
    expect(c.type).toContain("text/csv");
    expect(parseCsv(c.body).map((r) => r[0])).toEqual(["Name", "Client A", "Client B"]);
    signInAs(w.rep1);
    expect(parseCsv((await text(exportRoute.GET, "/api/export/contacts", { entity: "contacts" })).body)).toHaveLength(3);
    signInAs(w.p1User);
    expect((await text(exportRoute.GET, "/api/export/clients", { entity: "clients" })).status).toBe(403);
    expect((await text(exportRoute.GET, "/api/export/contacts", { entity: "contacts" })).status).toBe(403);
  });

  it("deal export is scoped; partners get no notes or probability", async () => {
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { notes: "=cmd|' /C calc'!A0" } });
    const all = parseCsv((await text(exportRoute.GET, "/api/export/deals", { entity: "deals" })).body);
    expect(all).toHaveLength(3);
    expect(all.find((r) => r[0] === "Rep1 deal via P1")!.at(-1)).toBe("'=cmd|' /C calc'!A0");
    signInAs(w.rep2);
    expect(parseCsv((await text(exportRoute.GET, "/api/export/deals", { entity: "deals" })).body).map((r) => r[0])).toEqual(["Deal", "Rep2 deal via P2"]);
    signInAs(w.p1User);
    const p = parseCsv((await text(exportRoute.GET, "/api/export/deals", { entity: "deals" })).body);
    expect(p[0]).toEqual(["Deal", "Client", "Stage", "Value", "Created", "Won on"]);
    expect(p).toHaveLength(2);
  });

  it("unknown export is 404", async () => {
    expect((await text(exportRoute.GET, "/api/export/users", { entity: "users" })).status).toBe(404);
  });
});

describe("CSV import", () => {
  const rows = [
    { Name: "New Co", Website: "https://new.test", "Contact Name": "Nina", "Contact Email": "nina@new.test" },
    { company: "client a", email: "alice@a.test" }, // existing client and contact (case-insensitive) -> skip
    { Name: "Client B", "Contact Name": "Ben", Email: "ben@b.test" }, // existing client, new contact -> add
    { Name: "New Co", "Contact Name": "Ned" }, // same file, second contact -> add
    { Name: "", Email: "x@x.test" }, // no name -> error
    { Name: "Bad Email Co", Email: "not-an-email" }, // invalid email -> error
  ];

  it("dry run reports the plan and writes nothing", async () => {
    const before = await prisma.client.count();
    const r = await imp(rows, true);
    expect(r.status).toBe(200);
    expect(r.data.summary).toEqual({ create: 1, addContact: 2, skip: 1, error: 2 });
    expect(r.data.outcomes.map((o: any) => [o.row, o.action])).toEqual([[2, "create"], [3, "skip"], [4, "add_contact"], [5, "add_contact"], [6, "error"], [7, "error"]]);
    expect(await prisma.client.count()).toBe(before);
  });

  it("import creates clients and contacts without duplicates, and is safe to re-run", async () => {
    await imp(rows);
    const newCo = await prisma.client.findFirstOrThrow({ where: { name: "New Co" }, include: { contacts: true } });
    expect(newCo.contacts.map((c) => c.name).sort()).toEqual(["Ned", "Nina"]);
    expect(await prisma.contact.count({ where: { clientId: w.clientB.id } })).toBe(2);
    expect(await prisma.client.count({ where: { name: { equals: "client a", mode: "insensitive" } } })).toBe(1);
    const again = await imp(rows);
    expect(again.data.summary).toMatchObject({ create: 0, addContact: 0 });
    expect(await prisma.client.count()).toBe(3);
  });

  it("is admin-only and limits size", async () => {
    signInAs(w.rep1);
    expect((await imp(rows)).status).toBe(403);
    signInAs(w.admin);
    expect((await imp([])).status).toBe(400);
    expect((await imp(Array.from({ length: 2001 }, (_, i) => ({ Name: `C${i}` })))).status).toBe(400);
  });
});

describe("retainer revenue", () => {
  beforeEach(async () => {
    // Partner 1 earns 10% of recurring revenue for 3 months.
    await prisma.partner.update({ where: { id: w.partner1.id }, data: { commissionTrigger: "RECURRING", recurringMonths: 3 } });
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { monthlyValue: 2000 } });
    await prisma.deal.create({ data: { name: "Second retainer", clientId: w.clientA.id, salesRepId: w.rep1.id, monthlyValue: 500, stage: "WON", wonAt: new Date(Date.UTC(2026, 2, 10)) } });
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { stage: "WON", wonAt: new Date(Date.UTC(2026, 2, 15)) } });
    // Open deal with a retainer: must not count.
    await prisma.deal.update({ where: { id: w.dealRep2.id }, data: { monthlyValue: 9999 } });
  });
  const fill = (year: number, month: number) => call(retainers.POST, { method: "POST", body: { year, month } });

  it("sums a client's won retainers into one entry and pays the recurring partner", async () => {
    const r = await fill(2026, 4);
    expect(r.status).toBe(200);
    expect(r.data.created).toEqual([{ client: "Client A", amount: 2500 }]);
    const e = await prisma.revenueEntry.findFirstOrThrow({ where: { year: 2026, month: 4, clientId: w.clientA.id } });
    expect(e).toMatchObject({ amount: 2500, isRecurring: true });
    const c = await prisma.commission.findUniqueOrThrow({ where: { autoKey: `rev:${w.partner1.id}:${w.clientA.id}:2026-04` } });
    expect(c.amount).toBe(250);
  });

  it("ignores deals won after the month, and never overwrites entered revenue", async () => {
    expect((await fill(2026, 2)).data.created).toEqual([]);
    await call(revenue.POST, { method: "POST", body: { year: 2026, month: 5, amount: 1234, clientId: w.clientA.id } });
    const r = await fill(2026, 5);
    expect(r.data.created).toEqual([]);
    expect(r.data.skipped).toHaveLength(1);
    expect((await prisma.revenueEntry.findFirstOrThrow({ where: { year: 2026, month: 5, clientId: w.clientA.id } })).amount).toBe(1234);
  });

  it("running twice at once creates one entry", async () => {
    await Promise.all(Array.from({ length: 12 }, () => fill(2026, 4)));
    expect(await prisma.revenueEntry.count({ where: { year: 2026, month: 4, clientId: w.clientA.id } })).toBe(1);
    expect(await prisma.commission.count({ where: { autoKey: { startsWith: `rev:${w.partner1.id}:${w.clientA.id}:2026-04` } } })).toBe(1);
  });

  it("is admin-only and validates the month", async () => {
    expect((await fill(2026, 13)).status).toBe(400);
    signInAs(w.rep1);
    expect((await fill(2026, 4)).status).toBe(403);
  });

  it("deal form accepts and clears a monthly retainer", async () => {
    const c = await call(deals.POST, { method: "POST", body: { name: "R", clientId: w.clientA.id, monthlyValue: "1500" } });
    expect(c.data.monthlyValue).toBe(1500);
    const u = await call(dealById.PUT, { method: "PUT", params: { id: c.data.id }, body: { monthlyValue: "" } });
    expect(u.data.monthlyValue).toBeNull();
    expect((await call(deals.POST, { method: "POST", body: { name: "R", clientId: w.clientA.id, monthlyValue: -1 } })).status).toBe(400);
  });
});

describe("reports", () => {
  const at = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
  beforeEach(async () => {
    // Deal 1 (rep1, partner1, 10k) won Mar 15 after being created Mar 5; deal 2 (rep2, 5k) open.
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { stage: "WON", createdAt: at(2026, 3, 5), wonAt: at(2026, 3, 15) } });
    await prisma.deal.create({ data: { name: "Lost one", value: 3000, stage: "LOST", lostAt: at(2026, 4, 1), clientId: w.clientA.id, salesRepId: w.rep1.id } });
    await prisma.deal.create({ data: { name: "Lost last year", value: 3000, stage: "LOST", lostAt: at(2025, 6, 1), clientId: w.clientA.id, salesRepId: w.rep1.id } });
    await prisma.deal.update({ where: { id: w.dealRep2.id }, data: { stage: "PROPOSAL", probability: 50, closeDate: null } });
    await prisma.lead.createMany({ data: [
      { partnerId: w.partner1.id, companyName: "L1", status: "ACCEPTED", createdAt: at(2026, 2, 1) },
      { partnerId: w.partner1.id, companyName: "L2", status: "REJECTED", createdAt: at(2026, 2, 2) },
      { partnerId: w.partner1.id, companyName: "L3", status: "SUBMITTED", createdAt: at(2026, 2, 3) },
    ] });
    await prisma.commission.updateMany({ data: { createdAt: at(2026, 3, 20) } });
  });
  const get = (from: string, to: string) => q(reports.GET, `/api/reports?from=${from}&to=${to}`);

  it("win rate, values and days to win count by close date within the range", async () => {
    const r = await get("2026-01-01", "2026-12-31");
    expect(r.status).toBe(200);
    expect(r.data.summary).toMatchObject({ won: 1, lost: 1, winRate: 50, wonValue: 10000, avgDealSize: 10000, avgDaysToWin: 10, openCount: 1, openValue: 5000, weightedPipeline: 2500 });
    const narrow = await get("2026-04-01", "2026-04-30");
    expect(narrow.data.summary).toMatchObject({ won: 0, lost: 1, winRate: 0 });
    const empty = await get("2024-01-01", "2024-12-31");
    expect(empty.data.summary).toMatchObject({ won: 0, lost: 0, winRate: null, avgDealSize: null });
  });

  it("pipeline, forecast, rep and partner breakdowns", async () => {
    const r = await get("2026-01-01", "2026-12-31");
    expect(r.data.pipelineByStage.find((p: any) => p.stage === "PROPOSAL")).toEqual({ stage: "PROPOSAL", count: 1, value: 5000, weighted: 2500 });
    expect(r.data.forecast.find((f: any) => f.label === "No close date")).toMatchObject({ count: 1, weighted: 2500 });
    const rep1 = r.data.byRep.find((x: any) => x.repId === w.rep1.id);
    expect(rep1).toMatchObject({ won: 1, wonValue: 10000, lost: 1, winRate: 50 });
    const p1 = r.data.byPartner.find((x: any) => x.partnerId === w.partner1.id);
    expect(p1).toMatchObject({ leads: 3, accepted: 1, declined: 1, acceptRate: 50, dealsWon: 1, wonValue: 10000, commissionPending: 1000 });
  });

  it("forecast buckets past-due and upcoming close dates", async () => {
    const now = new Date();
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 10));
    await prisma.deal.update({ where: { id: w.dealRep2.id }, data: { closeDate: nextMonth } });
    await prisma.deal.create({ data: { name: "Overdue", value: 1000, probability: 10, closeDate: at(2020, 1, 1), clientId: w.clientA.id, salesRepId: w.rep1.id } });
    const r = await get("2026-01-01", "2026-12-31");
    const key = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, "0")}`;
    expect(r.data.forecast.find((f: any) => f.label === key)).toMatchObject({ count: 1, value: 5000 });
    expect(r.data.forecast.find((f: any) => f.label === "Past due")).toMatchObject({ count: 1, weighted: 100 });
  });

  it("reps see only their own numbers and no breakdowns; partners are refused", async () => {
    signInAs(w.rep2);
    const r = await get("2026-01-01", "2026-12-31");
    expect(r.data.summary).toMatchObject({ won: 0, lost: 0, openCount: 1 });
    expect(r.data.byRep).toBeNull();
    expect(r.data.byPartner).toBeNull();
    signInAs(w.p1User);
    expect((await get("2026-01-01", "2026-12-31")).status).toBe(403);
  });

  it("rejects bad ranges", async () => {
    expect((await get("2026-12-31", "2026-01-01")).status).toBe(400);
    expect((await get("nope", "2026-01-01")).status).toBe(400);
  });
});
