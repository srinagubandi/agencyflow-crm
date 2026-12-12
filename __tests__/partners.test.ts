import { call, prisma, seedWorld, signInAs } from "./helpers";
import * as deals from "@/app/api/deals/route";
import * as dealById from "@/app/api/deals/[id]/route";
import * as leads from "@/app/api/leads/route";
import * as leadById from "@/app/api/leads/[id]/route";
import * as revenue from "@/app/api/revenue/route";
import * as partnerById from "@/app/api/partners/[id]/route";
import * as partners from "@/app/api/partners/route";
import * as commissionById from "@/app/api/commissions/[id]/route";
import * as notifications from "@/app/api/notifications/route";
import * as statement from "@/app/api/commissions/statement/route";
import * as tasks from "@/app/api/tasks/route";
import { commissionAmount, onRevenueSaved } from "@/lib/commissions";

let w: Awaited<ReturnType<typeof seedWorld>>;
beforeEach(async () => { w = await seedWorld(); signInAs(w.admin); });
afterAll(async () => { await prisma.$disconnect(); });

const setStage = (id: string, stage: string) => call(dealById.PUT, { method: "PUT", params: { id }, body: { stage } });
const autoWon = (dealId: string) => prisma.commission.findUnique({ where: { autoKey: `won:${dealId}` } });
const notesFor = (userId: string) => prisma.notification.findMany({ where: { userId } });

describe("commission math", () => {
  it("percentage of base or flat fee, rounded to cents", () => {
    expect(commissionAmount({ commissionType: "PERCENTAGE", commissionRate: 12.5 }, 9999.99)).toBe(1250);
    expect(commissionAmount({ commissionType: "FIXED", commissionRate: 500 }, 123456)).toBe(500);
  });
});

describe("commission when a deal is won", () => {
  it("creates one pending commission and tells the partner", async () => {
    // Partner 1 is 10% on deal won (the default trigger); deal value 10,000.
    expect((await setStage(w.dealRep1.id, "WON")).status).toBe(200);
    const c = await autoWon(w.dealRep1.id);
    expect(c).toMatchObject({ amount: 1000, status: "Pending", partnerId: w.partner1.id });
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: w.dealRep1.id } })).wonAt).not.toBeNull();
    expect((await notesFor(w.p1User.id)).map((n) => n.title)).toEqual(expect.arrayContaining([expect.stringMatching(/New commission: \$1,000/)]));
    await setStage(w.dealRep1.id, "WON");
    expect(await prisma.commission.count({ where: { autoKey: `won:${w.dealRep1.id}` } })).toBe(1);
  });

  it("works when a rep drags their own deal to Won", async () => {
    signInAs(w.rep2);
    await setStage(w.dealRep2.id, "WON");
    expect((await autoWon(w.dealRep2.id))?.amount).toBe(500); // partner 2 is a $500 flat fee
  });

  it("un-winning removes a pending commission; winning again recreates it", async () => {
    await setStage(w.dealRep1.id, "WON");
    await setStage(w.dealRep1.id, "NEGOTIATION");
    expect(await autoWon(w.dealRep1.id)).toBeNull();
    await setStage(w.dealRep1.id, "WON");
    expect(await autoWon(w.dealRep1.id)).not.toBeNull();
  });

  it("never removes or changes an approved commission", async () => {
    await setStage(w.dealRep1.id, "WON");
    const c = (await autoWon(w.dealRep1.id))!;
    await call(commissionById.PUT, { method: "PUT", params: { id: c.id }, body: { status: "Approved" } });
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { value: 50000 } });
    await setStage(w.dealRep1.id, "LOST");
    expect(await autoWon(w.dealRep1.id)).toMatchObject({ status: "Approved", amount: 1000 });
  });

  it("follows value and partner edits while still pending", async () => {
    await setStage(w.dealRep1.id, "WON");
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { value: "20000" } });
    expect((await autoWon(w.dealRep1.id))?.amount).toBe(2000);
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { partnerId: w.partner2.id } });
    expect(await autoWon(w.dealRep1.id)).toMatchObject({ partnerId: w.partner2.id, amount: 500 });
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { partnerId: null } });
    expect(await autoWon(w.dealRep1.id)).toBeNull();
  });

  it("deal created already Won pays out; deals without a partner don't", async () => {
    const r = await call(deals.POST, { method: "POST", body: { name: "Direct win", clientId: w.clientA.id, stage: "WON", value: 3000, partnerId: w.partner1.id } });
    expect((await autoWon(r.data.id))?.amount).toBe(300);
    const n = await call(deals.POST, { method: "POST", body: { name: "No partner", clientId: w.clientA.id, stage: "WON", value: 3000 } });
    expect(await autoWon(n.data.id)).toBeNull();
  });

  it("partners on other triggers get nothing on win", async () => {
    await prisma.partner.update({ where: { id: w.partner1.id }, data: { commissionTrigger: "RECURRING" } });
    await setStage(w.dealRep1.id, "WON");
    expect(await autoWon(w.dealRep1.id)).toBeNull();
  });

  it("partner hears when their commission is approved or paid", async () => {
    await setStage(w.dealRep1.id, "WON");
    const c = (await autoWon(w.dealRep1.id))!;
    await call(commissionById.PUT, { method: "PUT", params: { id: c.id }, body: { status: "Paid", payoutDate: "2026-12-10" } });
    expect((await notesFor(w.p1User.id)).some((n) => n.title.startsWith("Commission paid"))).toBe(true);
  });
});

describe("monthly (recurring) commissions", () => {
  beforeEach(async () => {
    await prisma.partner.update({ where: { id: w.partner1.id }, data: { commissionTrigger: "RECURRING", commissionRate: 10, recurringMonths: 3 } });
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { stage: "WON", wonAt: new Date(Date.UTC(2026, 2, 15)) } }); // won March 2026
  });
  const save = (month: number, amount: number) =>
    call(revenue.POST, { method: "POST", body: { year: 2026, month, amount, clientId: w.clientA.id } });
  const recurring = () => prisma.commission.findMany({ where: { autoKey: { startsWith: `rev:${w.partner1.id}:${w.clientA.id}:` } }, orderBy: { autoKey: "asc" } });

  it("pays a partner once per month even with two won deals on the same client", async () => {
    await prisma.deal.create({ data: { name: "Second P1 deal", value: 3000, stage: "WON", wonAt: new Date(Date.UTC(2026, 3, 2)), clientId: w.clientA.id, salesRepId: w.rep1.id, partnerId: w.partner1.id } });
    await save(4, 2000);
    const rows = await recurring();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 200, dealId: w.dealRep1.id });
  });

  it("moving a won deal out and back keeps the original window and drops pending months", async () => {
    await save(3, 2000);
    expect(await recurring()).toHaveLength(1);
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "LOST" } });
    expect(await recurring()).toHaveLength(0);
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "WON" } });
    const d = await prisma.deal.findUniqueOrThrow({ where: { id: w.dealRep1.id } });
    expect(d.wonAt!.toISOString().slice(0, 10)).toBe("2026-03-15");
    await save(6, 2000); // month 4 of a 3-month window: nothing
    expect(await recurring()).toHaveLength(0);
  });

  it("pays for the won month and the next ones up to the limit only", async () => {
    for (const m of [2, 3, 4, 5, 6]) await save(m, 2000);
    const rows = await recurring();
    expect(rows.map((r) => r.autoKey)).toEqual([`rev:${w.partner1.id}:${w.clientA.id}:2026-03`, `rev:${w.partner1.id}:${w.clientA.id}:2026-04`, `rev:${w.partner1.id}:${w.clientA.id}:2026-05`]);
    expect(rows.every((r) => r.amount === 200)).toBe(true);
  });

  it("updates a pending month when revenue is corrected, not an approved one", async () => {
    await save(3, 2000);
    await save(3, 3000);
    expect((await recurring())[0].amount).toBe(300);
    await prisma.commission.updateMany({ data: { status: "Approved" } });
    await save(3, 9000);
    expect((await recurring())[0].amount).toBe(300);
  });

  it("no limit when months is blank; revenue without a client is ignored", async () => {
    await call(partnerById.PUT, { method: "PUT", params: { id: w.partner1.id }, body: { recurringMonths: "" } });
    await save(12, 1000);
    expect((await recurring()).map((r) => r.autoKey)).toEqual([`rev:${w.partner1.id}:${w.clientA.id}:2026-12`]);
    await call(revenue.POST, { method: "POST", body: { year: 2026, month: 11, amount: 5000, clientId: null } });
    expect(await recurring()).toHaveLength(1);
  });

  it("saving the same month twice at once creates one commission", async () => {
    const entry = await prisma.revenueEntry.create({ data: { year: 2026, month: 4, amount: 1000, clientId: w.clientA.id } });
    await Promise.all([onRevenueSaved(entry), onRevenueSaved(entry), onRevenueSaved(entry)]);
    expect(await recurring()).toHaveLength(1);
  });
});

describe("partner leads", () => {
  const submit = (body: object) => call(leads.POST, { method: "POST", body });

  it("partner submits a lead; admins are notified; partner sees it as Received", async () => {
    signInAs(w.p1User);
    const r = await submit({ companyName: "Bright Smiles", contactName: "Dr. Kim", email: "kim@brightsmiles.test", phone: "555" });
    expect(r.status).toBe(201);
    expect(r.data.status).toBe("Received");
    expect((await notesFor(w.admin.id)).some((n) => n.title.includes("Bright Smiles"))).toBe(true);
    const mine = await call(leads.GET);
    expect(mine.data).toHaveLength(1);
  });

  it("partner can't submit on another partner's behalf or see their leads", async () => {
    signInAs(w.p1User);
    const r = await submit({ companyName: "Sneaky", partnerId: w.partner2.id });
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: r.data.id } })).partnerId).toBe(w.partner1.id);
    signInAs(w.p2User);
    expect((await call(leads.GET)).data).toEqual([]);
  });

  it("reps can't use the lead inbox; unlinked partner logins can't submit", async () => {
    signInAs(w.rep1);
    expect((await call(leads.GET)).status).toBe(403);
    const loner = await prisma.user.create({ data: { name: "Loner", email: "loner@test.local", role: "PARTNER" } });
    signInAs(loner);
    expect((await submit({ companyName: "X" })).status).toBe(403);
  });

  it("flags duplicates by name, email or business domain, without telling the partner who", async () => {
    signInAs(w.p1User);
    const byName = await submit({ companyName: "client a" });
    const byEmail = await submit({ companyName: "Other", email: "ALICE@a.test" });
    const byDomain = await submit({ companyName: "Other 2", email: "someone@a.test" });
    const gmail = await submit({ companyName: "Fresh Co", email: "x@gmail.com" });
    signInAs(w.p2User);
    const laterLead = await submit({ companyName: "Fresh Co" });
    signInAs(w.admin);
    const get = async (id: string) => (await prisma.lead.findUniqueOrThrow({ where: { id } })).duplicateNote;
    expect(await get(byName.data.id)).toMatch(/Client A/);
    expect(await get(byEmail.data.id)).toMatch(/Client A/);
    expect(await get(byDomain.data.id)).toMatch(/Client A/);
    expect(await get(gmail.data.id)).toBeNull();
    expect(await get(laterLead.data.id)).toMatch(/Partner One Co/);
    signInAs(w.p2User);
    expect(JSON.stringify((await call(leads.GET)).data)).not.toMatch(/Partner One/);
  });

  it("accepting creates the client, contact and deal, assigns the rep and tells everyone", async () => {
    signInAs(w.p1User);
    const r = await submit({ companyName: "Bright Smiles", contactName: "Dr. Kim", email: "kim@bright.test", notes: "Wants SEO" });
    signInAs(w.admin);
    const a = await call(leadById.POST, { method: "POST", params: { id: r.data.id }, body: { action: "accept", salesRepId: w.rep1.id, value: "8000" } });
    expect(a.status).toBe(200);
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: a.data.dealId }, include: { client: { include: { contacts: true } } } });
    expect(deal).toMatchObject({ name: "Bright Smiles", value: 8000, salesRepId: w.rep1.id, partnerId: w.partner1.id, notes: "Wants SEO" });
    expect(deal.client.contacts[0]).toMatchObject({ name: "Dr. Kim", email: "kim@bright.test" });
    expect((await notesFor(w.rep1.id)).some((n) => n.title.includes("Bright Smiles"))).toBe(true);
    expect((await notesFor(w.p1User.id)).some((n) => n.title.startsWith("Lead accepted"))).toBe(true);
    signInAs(w.p1User);
    expect((await call(leads.GET)).data[0].status).toBe("In progress");
    signInAs(w.rep1);
    await setStage(deal.id, "WON");
    signInAs(w.p1User);
    expect((await call(leads.GET)).data[0]).toMatchObject({ status: "Won", dealValue: 8000 });
  });

  it("can attach to an existing client; can't be reviewed twice, even at once", async () => {
    signInAs(w.p1User);
    const r = await submit({ companyName: "Client A expansion" });
    signInAs(w.admin);
    const results = await Promise.all([1, 2, 3].map(() =>
      call(leadById.POST, { method: "POST", params: { id: r.data.id }, body: { action: "accept", clientId: w.clientA.id } })));
    expect(results.filter((x) => x.status === 200)).toHaveLength(1);
    expect(await prisma.deal.count({ where: { name: "Client A expansion" } })).toBe(1);
    expect(await prisma.client.count({ where: { name: "Client A expansion" } })).toBe(0);
    expect((await call(leadById.POST, { method: "POST", params: { id: r.data.id }, body: { action: "reject", reason: "x" } })).status).toBe(409);
  });

  it("rejecting needs a reason, which the partner sees", async () => {
    signInAs(w.p1User);
    const r = await submit({ companyName: "Not a fit" });
    signInAs(w.admin);
    expect((await call(leadById.POST, { method: "POST", params: { id: r.data.id }, body: { action: "reject" } })).status).toBe(400);
    await call(leadById.POST, { method: "POST", params: { id: r.data.id }, body: { action: "reject", reason: "Outside our service area" } });
    signInAs(w.p1User);
    expect((await call(leads.GET)).data[0]).toMatchObject({ status: "Not accepted", rejectReason: "Outside our service area" });
  });

  it("lead-accepted partners earn their flat fee on accept, once", async () => {
    await prisma.partner.update({ where: { id: w.partner2.id }, data: { commissionTrigger: "LEAD_ACCEPTED", commissionType: "FIXED", commissionRate: 250 } });
    signInAs(w.p2User);
    const r = await submit({ companyName: "Fee Co" });
    signInAs(w.admin);
    await call(leadById.POST, { method: "POST", params: { id: r.data.id }, body: { action: "accept" } });
    const c = await prisma.commission.findUniqueOrThrow({ where: { autoKey: `lead:${r.data.id}` } });
    expect(c).toMatchObject({ amount: 250, status: "Pending", partnerId: w.partner2.id });
  });

  it("only staff/partner roles in scope: reps can't accept", async () => {
    signInAs(w.p1User);
    const r = await submit({ companyName: "Rep try" });
    signInAs(w.rep1);
    expect((await call(leadById.POST, { method: "POST", params: { id: r.data.id }, body: { action: "accept" } })).status).toBe(403);
  });
});

describe("notifications", () => {
  it("each user sees only their own and can mark them read", async () => {
    await prisma.notification.create({ data: { userId: w.rep1.id, title: "for rep1" } });
    await prisma.notification.create({ data: { userId: w.rep2.id, title: "for rep2" } });
    signInAs(w.rep1);
    const r = await call(notifications.GET);
    expect(r.data.items.map((n: any) => n.title)).toEqual(["for rep1"]);
    expect(r.data.unread).toBe(1);
    const other = await prisma.notification.findFirstOrThrow({ where: { userId: w.rep2.id } });
    await call(notifications.POST, { method: "POST", body: { ids: [other.id] } });
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: other.id } })).readAt).toBeNull();
    await call(notifications.POST, { method: "POST", body: { all: true } });
    expect((await call(notifications.GET)).data.unread).toBe(0);
  });

  it("reminds about due and overdue tasks once a day", async () => {
    await prisma.task.update({ where: { id: w.task1.id }, data: { dueDate: new Date(Date.now() - 2 * 86400000) } });
    signInAs(w.rep1);
    await call(notifications.GET);
    await call(notifications.GET);
    const n = await notesFor(w.rep1.id);
    expect(n.filter((x) => x.title.startsWith("Overdue"))).toHaveLength(1);
  });

  it("assigning a task to someone else notifies them", async () => {
    signInAs(w.rep1);
    await call(tasks.POST, { method: "POST", body: { title: "Call the client", assigneeId: w.rep2.id } });
    expect((await notesFor(w.rep2.id)).some((n) => n.title.includes("Call the client"))).toBe(true);
  });
});

describe("commission statements", () => {
  it("partner downloads only their own statement as CSV with totals", async () => {
    await prisma.commission.create({ data: { dealId: w.dealRep1.id, partnerId: w.partner1.id, amount: 250, status: "Paid", notes: "=HYPERLINK(\"http://evil\")" } });
    signInAs(w.p1User);
    const req = new (require("next/server").NextRequest)(`http://localhost/api/commissions/statement?partnerId=${w.partner2.id}`);
    const res: Response = await statement.GET(req, {});
    const text = await res.text();
    expect(res.headers.get("content-type")).toMatch(/text\/csv/);
    expect(text).toContain("Total Paid,250.00");
    expect(text).toContain("Total Pending,1000.00");
    expect(text).not.toContain("Rep2 deal");
    expect(text).toContain("\"'=HYPERLINK"); // formula neutralised
  });
  it("admins must pick a partner; reps can't download", async () => {
    expect((await call(statement.GET)).status).toBe(400);
    signInAs(w.rep1);
    expect((await call(statement.GET)).status).toBe(403);
  });
});

describe("partner settings", () => {
  it("flat-fee partners default to deal won; lead accepted needs a flat fee", async () => {
    const flat = await call(partners.POST, { method: "POST", body: { name: "Flat Co", commissionType: "FIXED", commissionRate: 500 } });
    expect(flat.data).toMatchObject({ commissionTrigger: "DEAL_WON" });
    expect((await call(partners.POST, { method: "POST", body: { name: "Bad Co", commissionType: "PERCENTAGE", commissionTrigger: "LEAD_ACCEPTED" } })).status).toBe(400);
    expect((await call(partnerById.PUT, { method: "PUT", params: { id: w.partner1.id }, body: { commissionTrigger: "LEAD_ACCEPTED" } })).status).toBe(400);
    expect((await call(partnerById.PUT, { method: "PUT", params: { id: w.partner2.id }, body: { commissionTrigger: "LEAD_ACCEPTED" } })).status).toBe(200);
  });

  it("new partners default to monthly commissions for 12 months", async () => {
    const r = await call(partners.POST, { method: "POST", body: { name: "Default Co", commissionRate: 10 } });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ commissionTrigger: "RECURRING", recurringMonths: 12 });
    const won = await call(partners.POST, { method: "POST", body: { name: "Won Co", commissionTrigger: "DEAL_WON" } });
    expect(won.data).toMatchObject({ commissionTrigger: "DEAL_WON", recurringMonths: null });
    const open = await call(partners.POST, { method: "POST", body: { name: "Open Co", commissionTrigger: "RECURRING", recurringMonths: "" } });
    expect(open.data).toMatchObject({ commissionTrigger: "RECURRING", recurringMonths: null });
    // Existing partners are untouched: seeded ones stay on deal won.
    expect((await prisma.partner.findUniqueOrThrow({ where: { id: w.partner1.id } })).commissionTrigger).toBe("DEAL_WON");
  });

  it("a monthly-default partner earns on the client's payments, not on the win", async () => {
    const p = (await call(partners.POST, { method: "POST", body: { name: "Monthly Co", commissionRate: 10 } })).data;
    const deal = await prisma.deal.create({ data: { name: "Monthly deal", value: 9000, clientId: w.clientA.id, partnerId: p.id, salesRepId: w.admin.id } });
    await call(dealById.PUT, { method: "PUT", params: { id: deal.id }, body: { stage: "WON" } });
    expect(await prisma.commission.count({ where: { partnerId: p.id } })).toBe(0);
    await call(revenue.POST, { method: "POST", body: { year: new Date().getUTCFullYear(), month: new Date().getUTCMonth() + 1, amount: 2000, clientId: w.clientA.id } });
    const c = await prisma.commission.findMany({ where: { partnerId: p.id } });
    expect(c.map((x) => x.amount)).toEqual([200]);
  });

  it("admin sets the commission trigger and month limit", async () => {
    const r = await call(partnerById.PUT, { method: "PUT", params: { id: w.partner1.id }, body: { commissionTrigger: "RECURRING", recurringMonths: "12" } });
    expect(r.data).toMatchObject({ commissionTrigger: "RECURRING", recurringMonths: 12 });
    expect((await call(partnerById.PUT, { method: "PUT", params: { id: w.partner1.id }, body: { commissionTrigger: "SOMETIMES" } })).status).toBe(400);
  });
});

describe("partner dashboard", () => {
  it("summarises the partner's own leads and money only", async () => {
    await prisma.commission.update({ where: { id: w.commission1.id }, data: { status: "Paid" } });
    await prisma.lead.create({ data: { partnerId: w.partner1.id, companyName: "Open lead" } });
    await prisma.lead.create({ data: { partnerId: w.partner2.id, companyName: "Not mine" } });
    signInAs(w.p1User);
    const d = (await call(require("@/app/api/dashboard/route").GET)).data;
    expect(d.partnerSummary).toEqual({ leadsSent: 1, leadsOpen: 1, leadsWon: 0, owed: 0, paid: 1000 });
    signInAs(w.admin);
    expect((await call(require("@/app/api/dashboard/route").GET)).data.partnerSummary).toBeNull();
  });
});
