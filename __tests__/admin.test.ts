import { NextRequest } from "next/server";
import { call, prisma, seedWorld, signInAs } from "./helpers";
import * as audit from "@/app/api/audit/route";
import * as config from "@/app/api/config/route";
import * as stages from "@/app/api/settings/stages/route";
import * as settings from "@/app/api/settings/route";
import * as fields from "@/app/api/custom-fields/route";
import * as fieldById from "@/app/api/custom-fields/[id]/route";
import * as clients from "@/app/api/clients/route";
import * as clientById from "@/app/api/clients/[id]/route";
import * as contacts from "@/app/api/contacts/route";
import * as deals from "@/app/api/deals/route";
import * as dealById from "@/app/api/deals/[id]/route";
import * as commissionById from "@/app/api/commissions/[id]/route";
import * as teamUser from "@/app/api/team/users/[id]/route";
import * as exportRoute from "@/app/api/export/[entity]/route";
import { parseCsv } from "@/lib/csv";
import { diff } from "@/lib/audit";

let w: Awaited<ReturnType<typeof seedWorld>>;
beforeEach(async () => { w = await seedWorld(); signInAs(w.admin); });
afterAll(async () => { await prisma.$disconnect(); });

const logs = () => prisma.auditLog.findMany({ orderBy: { createdAt: "asc" } });
const addField = (body: any) => call(fields.POST, { method: "POST", body });
const stageBody = (over: Record<string, any> = {}) => ({
  stages: {
    LEAD: { label: "Lead", probability: 10, hidden: false },
    QUALIFIED: { label: "Qualified", probability: 25, hidden: false },
    PROPOSAL: { label: "Proposal", probability: 50, hidden: false },
    NEGOTIATION: { label: "Negotiation", probability: 75, hidden: false },
    WON: { label: "Won", probability: 100, hidden: false },
    LOST: { label: "Lost", probability: 0, hidden: false },
    ...over,
  },
});

describe("audit log", () => {
  it("records creates, field-level updates and deletes with the actor", async () => {
    const c = await call(clients.POST, { method: "POST", body: { name: "Audit Co" } });
    await call(clientById.PUT, { method: "PUT", params: { id: c.data.id }, body: { name: "Audit Co", phone: "555-1000" } });
    await call(clientById.DELETE, { method: "DELETE", params: { id: c.data.id } });
    const l = await logs();
    expect(l.map((x) => [x.action, x.entity])).toEqual([["create", "Client"], ["update", "Client"], ["delete", "Client"]]);
    expect(l[1].changes).toEqual({ phone: [null, "555-1000"] }); // unchanged name isn't listed
    expect(l.every((x) => x.actorId === w.admin.id && x.actorName === "Admin")).toBe(true);
  });

  it("an edit that changes nothing is not logged", async () => {
    await call(clientById.PUT, { method: "PUT", params: { id: w.clientA.id }, body: { name: "Client A" } });
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("logs deal stage moves, commission approvals and role changes", async () => {
    signInAs(w.rep1);
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "PROPOSAL", value: 12000 } });
    signInAs(w.admin);
    await call(commissionById.PUT, { method: "PUT", params: { id: w.commission1.id }, body: { status: "Approved" } });
    await call(teamUser.PUT, { method: "PUT", params: { id: w.rep2.id }, body: { active: false } });
    const l = await logs();
    const deal = l.find((x) => x.entity === "Deal")!;
    expect(deal.actorId).toBe(w.rep1.id);
    expect(deal.changes).toEqual({ stage: ["LEAD", "PROPOSAL"], value: [10000, 12000] });
    expect(l.find((x) => x.entity === "Commission")!.changes).toEqual({ status: ["Pending", "Approved"] });
    expect(l.find((x) => x.entity === "User")!.changes).toEqual({ active: [true, false] });
  });

  it("never stores secrets", async () => {
    expect(diff({ password: "a", token: "x", name: "A" }, { password: "b", token: "y", name: "B" })).toEqual({ name: ["A", "B"] });
    await call(settings.PUT, { method: "PUT", body: { agencyName: "New Name", logoData: "data:image/png;base64,AAAA" } });
    const l = await logs();
    expect(l).toHaveLength(1);
    expect(JSON.stringify(l[0])).not.toContain("AAAA");
    // Saving the same logo again doesn't log a logo change.
    await call(settings.PUT, { method: "PUT", body: { agencyName: "New Name", logoData: "data:image/png;base64,AAAA" } });
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it("admin-only API with filters, paging and CSV", async () => {
    for (let i = 0; i < 55; i++) await prisma.auditLog.create({ data: { action: "create", entity: i % 2 ? "Deal" : "Client", summary: `entry ${i}`, actorName: "X" } });
    const p1 = await call(audit.GET, { url: "http://localhost/api/audit" });
    expect(p1.data.items).toHaveLength(50);
    const p2 = await call(audit.GET, { url: `http://localhost/api/audit?cursor=${p1.data.nextCursor}` });
    expect(p2.data.items).toHaveLength(5);
    expect(p2.data.nextCursor).toBeNull();
    const ids = new Set([...p1.data.items, ...p2.data.items].map((x: any) => x.id));
    expect(ids.size).toBe(55);
    expect((await call(audit.GET, { url: "http://localhost/api/audit?entity=Deal" })).data.items).toHaveLength(27);
    expect((await call(audit.GET, { url: "http://localhost/api/audit?q=ENTRY%2054" })).data.items).toHaveLength(1);
    const res: Response = await audit.GET(new NextRequest("http://localhost/api/audit?format=csv&entity=Client"), {});
    expect(parseCsv(await res.text())).toHaveLength(29);
    signInAs(w.rep1);
    expect((await call(audit.GET, { url: "http://localhost/api/audit" })).status).toBe(403);
  });
});

describe("pipeline stages", () => {
  it("renames stages, and new and moved deals use the agency's probabilities", async () => {
    const r = await call(stages.PUT, { method: "PUT", body: stageBody({ QUALIFIED: { label: "Discovery", probability: 30, hidden: false } }) });
    expect(r.status).toBe(200);
    const cfg = await call(config.GET);
    expect(cfg.data.stages.find((s: any) => s.stage === "QUALIFIED")).toMatchObject({ label: "Discovery", probability: 30 });
    const d = await call(deals.POST, { method: "POST", body: { name: "N", clientId: w.clientA.id, stage: "QUALIFIED" } });
    expect(d.data.probability).toBe(30);
    // The stage history uses the agency's name for the stage.
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "QUALIFIED" } });
    expect((await prisma.activity.findFirstOrThrow({ where: { dealId: w.dealRep1.id, type: "STAGE_CHANGE" } })).notes).toBe("Moved from Lead to Discovery");
  });

  it("optionally updates open deals; won and lost stay fixed", async () => {
    await call(stages.PUT, { method: "PUT", body: { ...stageBody({ LEAD: { label: "Lead", probability: 5, hidden: false }, WON: { label: "Closed", probability: 50, hidden: true } }), applyToOpenDeals: true } });
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: w.dealRep1.id } })).probability).toBe(5);
    const won = (await call(config.GET)).data.stages.find((s: any) => s.stage === "WON");
    expect(won).toMatchObject({ label: "Closed", probability: 100, hidden: false });
  });

  it("a stage can be turned off only when empty, and then can't be used", async () => {
    await prisma.deal.update({ where: { id: w.dealRep2.id }, data: { stage: "NEGOTIATION" } });
    const blocked = await call(stages.PUT, { method: "PUT", body: stageBody({ NEGOTIATION: { label: "Negotiation", probability: 75, hidden: true } }) });
    expect(blocked.status).toBe(400);
    expect(blocked.data.error).toMatch(/1 deal/);
    await prisma.deal.update({ where: { id: w.dealRep2.id }, data: { stage: "PROPOSAL" } });
    expect((await call(stages.PUT, { method: "PUT", body: stageBody({ NEGOTIATION: { label: "Negotiation", probability: 75, hidden: true } }) })).status).toBe(200);
    expect((await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "NEGOTIATION" } })).status).toBe(400);
    expect((await call(deals.POST, { method: "POST", body: { name: "N", clientId: w.clientA.id, stage: "NEGOTIATION" } })).status).toBe(400);
  });

  it("rejects duplicate names, bad percentages, and non-admins", async () => {
    expect((await call(stages.PUT, { method: "PUT", body: stageBody({ PROPOSAL: { label: "lead", probability: 50, hidden: false } }) })).status).toBe(400);
    expect((await call(stages.PUT, { method: "PUT", body: stageBody({ PROPOSAL: { label: "P", probability: 150, hidden: false } }) })).status).toBe(400);
    signInAs(w.rep1);
    expect((await call(stages.PUT, { method: "PUT", body: stageBody() })).status).toBe(403);
  });
});

describe("custom fields", () => {
  beforeEach(async () => {
    await addField({ entity: "CLIENT", label: "Practice size", type: "SELECT", options: ["Small", "Large"], required: true });
    await addField({ entity: "CLIENT", label: "Chairs", type: "NUMBER" });
    await addField({ entity: "DEAL", label: "Go-live", type: "DATE" });
    await addField({ entity: "DEAL", label: "Signed", type: "CHECKBOX" });
  });

  it("creates keys from labels and keeps them unique", async () => {
    const again = await addField({ entity: "CLIENT", label: "Practice Size!", type: "TEXT" });
    expect(again.data.key).toBe("practice_size_2");
    const all = await call(fields.GET);
    expect(all.data.map((f: any) => f.key)).toEqual(expect.arrayContaining(["practice_size", "chairs", "go_live", "signed"]));
    expect((await addField({ entity: "CLIENT", label: "Tier", type: "SELECT", options: [] })).status).toBe(400);
  });

  it("validates and coerces values; required on create", async () => {
    expect((await call(clients.POST, { method: "POST", body: { name: "X" } })).status).toBe(400);
    expect((await call(clients.POST, { method: "POST", body: { name: "X", customFields: { practice_size: "Medium" } } })).data.error).toMatch(/one of Small, Large/);
    expect((await call(clients.POST, { method: "POST", body: { name: "X", customFields: { practice_size: "small", chairs: "abc" } } })).data.error).toMatch(/Chairs: must be a number/);
    const ok = await call(clients.POST, { method: "POST", body: { name: "X", customFields: { practice_size: "small", chairs: "1,200", junk: "dropped" } } });
    expect(ok.status).toBe(201);
    expect(ok.data.customFields).toEqual({ practice_size: "Small", chairs: 1200 });
    const d = await call(deals.POST, { method: "POST", body: { name: "D", clientId: w.clientA.id, customFields: { go_live: "2027-02-30x", signed: "yes" } } });
    expect(d.status).toBe(400);
    const d2 = await call(deals.POST, { method: "POST", body: { name: "D", clientId: w.clientA.id, customFields: { go_live: "2027-02-01", signed: "yes" } } });
    expect(d2.data.customFields).toEqual({ go_live: "2027-02-01", signed: true });
  });

  it("updates merge, clearing removes a value, and required can't be cleared", async () => {
    const c = await call(clients.POST, { method: "POST", body: { name: "X", customFields: { practice_size: "Small", chairs: 4 } } });
    const u = await call(clientById.PUT, { method: "PUT", params: { id: c.data.id }, body: { customFields: { chairs: "" } } });
    expect(u.data.customFields).toEqual({ practice_size: "Small" });
    expect((await call(clientById.PUT, { method: "PUT", params: { id: c.data.id }, body: { customFields: { practice_size: "" } } })).status).toBe(400);
    // An update that doesn't send customFields leaves them alone.
    const n = await call(clientById.PUT, { method: "PUT", params: { id: c.data.id }, body: { phone: "1" } });
    expect(n.data.customFields).toEqual({ practice_size: "Small" });
    // Existing clients created before the required field existed can still be edited.
    expect((await call(clientById.PUT, { method: "PUT", params: { id: w.clientA.id }, body: { phone: "2" } })).status).toBe(200);
  });

  it("archiving hides a field but keeps its data; type is fixed", async () => {
    const c = await call(clients.POST, { method: "POST", body: { name: "X", customFields: { practice_size: "Small", chairs: 4 } } });
    const chairs = await prisma.customField.findFirstOrThrow({ where: { key: "chairs" } });
    await call(fieldById.PUT, { method: "PUT", params: { id: chairs.id }, body: { archived: true } });
    expect((await call(config.GET)).data.customFields.some((f: any) => f.key === "chairs")).toBe(false);
    const u = await call(clientById.PUT, { method: "PUT", params: { id: c.data.id }, body: { customFields: { chairs: 99, practice_size: "Large" } } });
    expect(u.data.customFields).toEqual({ practice_size: "Large", chairs: 4 }); // archived value untouched
    expect((await call(fieldById.PUT, { method: "PUT", params: { id: chairs.id }, body: { options: ["a"] } })).status).toBe(400);
  });

  it("custom fields show up in CSV exports", async () => {
    await call(clientById.PUT, { method: "PUT", params: { id: w.clientA.id }, body: { customFields: { practice_size: "Large", chairs: 7 } } });
    const res: Response = await exportRoute.GET(new NextRequest("http://localhost/api/export/clients"), { params: { entity: "clients" } });
    const rows = parseCsv(await res.text());
    expect(rows[0].slice(-2)).toEqual(["Practice size", "Chairs"]);
    expect(rows.find((r) => r[0] === "Client A")!.slice(-2)).toEqual(["Large", "7"]);
  });

  it("partners never receive a deal's custom fields", async () => {
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { customFields: { go_live: "2027-01-01" } } });
    signInAs(w.p1User);
    expect((await call(dealById.GET, { params: { id: w.dealRep1.id } })).data.customFields).toBeUndefined();
    const list = await call(deals.GET);
    expect(list.data[0].customFields).toBeUndefined();
    expect(list.data[0].notes).toBeUndefined();
  });

  it("field admin is admin-only; contacts get fields too", async () => {
    await addField({ entity: "CONTACT", label: "Birthday", type: "DATE" });
    const ct = await call(contacts.POST, { method: "POST", body: { name: "C", clientId: w.clientA.id, customFields: { birthday: "1990-05-01" } } });
    expect(ct.data.customFields).toEqual({ birthday: "1990-05-01" });
    signInAs(w.rep1);
    expect((await addField({ entity: "CLIENT", label: "Z" })).status).toBe(403);
    expect((await call(fields.GET)).status).toBe(403);
    expect((await call(config.GET)).status).toBe(200);
  });
});
