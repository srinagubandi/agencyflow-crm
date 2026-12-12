import { call, prisma, seedWorld, signInAs } from "./helpers";
import * as deals from "@/app/api/deals/route";
import * as dealById from "@/app/api/deals/[id]/route";
import * as clients from "@/app/api/clients/route";
import * as clientById from "@/app/api/clients/[id]/route";
import * as contacts from "@/app/api/contacts/route";
import * as contactById from "@/app/api/contacts/[id]/route";
import * as partners from "@/app/api/partners/route";
import * as partnerById from "@/app/api/partners/[id]/route";
import * as commissions from "@/app/api/commissions/route";
import * as commissionById from "@/app/api/commissions/[id]/route";
import * as tasks from "@/app/api/tasks/route";
import * as taskById from "@/app/api/tasks/[id]/route";
import * as activities from "@/app/api/activities/route";
import * as revenue from "@/app/api/revenue/route";
import * as users from "@/app/api/users/route";
import * as dashboard from "@/app/api/dashboard/route";

let w: Awaited<ReturnType<typeof seedWorld>>;
beforeEach(async () => { w = await seedWorld(); signInAs(null); });
afterAll(async () => { await prisma.$disconnect(); });

describe("signed out", () => {
  const routes: [string, Function][] = [
    ["deals GET", deals.GET], ["clients GET", clients.GET], ["partners GET", partners.GET],
    ["commissions GET", commissions.GET], ["tasks GET", tasks.GET], ["revenue GET", revenue.GET],
    ["users GET", users.GET], ["dashboard GET", dashboard.GET],
  ];
  it.each(routes)("%s returns 401", async (_n, h) => {
    expect((await call(h)).status).toBe(401);
  });
  it("cannot create or edit anything", async () => {
    expect((await call(deals.POST, { method: "POST", body: { name: "x", clientId: w.clientA.id } })).status).toBe(401);
    expect((await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { value: 1 } })).status).toBe(401);
  });
});

describe("deals", () => {
  it("rep sees only their own deals", async () => {
    signInAs(w.rep1);
    const r = await call(deals.GET);
    expect(r.data.map((d: any) => d.id)).toEqual([w.dealRep1.id]);
  });

  it("rep cannot read, edit or delete another rep's deal (404, no leak)", async () => {
    signInAs(w.rep1);
    expect((await call(dealById.GET, { params: { id: w.dealRep2.id } })).status).toBe(404);
    expect((await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep2.id }, body: { value: 1 } })).status).toBe(404);
    expect((await call(dealById.DELETE, { method: "DELETE", params: { id: w.dealRep2.id } })).status).toBe(404);
    const d = await prisma.deal.findUnique({ where: { id: w.dealRep2.id } });
    expect(d?.value).toBe(5000);
  });

  it("rep can edit own deal; stage sets probability", async () => {
    signInAs(w.rep1);
    const r = await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "PROPOSAL", value: "12500" } });
    expect(r.status).toBe(200);
    expect(r.data.probability).toBe(50);
    expect(r.data.value).toBe(12500);
  });

  it("rep cannot reassign a deal to another rep or forge fields", async () => {
    signInAs(w.rep1);
    const r = await call(dealById.PUT, {
      method: "PUT", params: { id: w.dealRep1.id },
      body: { salesRepId: w.rep2.id, probability: 99, createdAt: "2000-01-01", id: "hijack" },
    });
    expect(r.status).toBe(200);
    const d = await prisma.deal.findUnique({ where: { id: w.dealRep1.id } });
    expect(d?.salesRepId).toBe(w.rep1.id);
    expect(d?.probability).toBe(10);
  });

  it("rep creating a deal always owns it, even if they name someone else", async () => {
    signInAs(w.rep1);
    const r = await call(deals.POST, { method: "POST", body: { name: "New", clientId: w.clientA.id, salesRepId: w.rep2.id, value: "100" } });
    expect(r.status).toBe(201);
    expect(r.data.salesRep.id).toBe(w.rep1.id);
  });

  it("admin can reassign a deal", async () => {
    signInAs(w.admin);
    const r = await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { salesRepId: w.rep2.id } });
    expect(r.status).toBe(200);
    expect(r.data.salesRepId).toBe(w.rep2.id);
  });

  it("partner sees only deals they referred and cannot change any", async () => {
    signInAs(w.p1User);
    const r = await call(deals.GET);
    expect(r.data.map((d: any) => d.id)).toEqual([w.dealRep1.id]);
    expect((await call(dealById.GET, { params: { id: w.dealRep2.id } })).status).toBe(404);
    expect((await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { value: 1 } })).status).toBe(403);
    expect((await call(deals.POST, { method: "POST", body: { name: "x", clientId: w.clientA.id } })).status).toBe(403);
    expect((await call(dealById.DELETE, { method: "DELETE", params: { id: w.dealRep1.id } })).status).toBe(403);
  });

  it("rejects bad input with 400 instead of crashing", async () => {
    signInAs(w.admin);
    expect((await call(deals.POST, { method: "POST", body: { clientId: w.clientA.id } })).status).toBe(400);
    expect((await call(deals.POST, { method: "POST", body: { name: "x", clientId: w.clientA.id, stage: "BOGUS" } })).status).toBe(400);
    expect((await call(deals.POST, { method: "POST", body: { name: "x", clientId: w.clientA.id, value: "-5" } })).status).toBe(400);
    expect((await call(deals.POST, { method: "POST", body: { name: "x", clientId: w.clientA.id, closeDate: "not a date" } })).status).toBe(400);
    expect((await call(deals.POST, { method: "POST", body: { name: "x", clientId: "missing" } })).status).toBe(400);
    expect((await call(deals.POST, { method: "POST", rawBody: "{not json" })).status).toBe(400);
  });

  it("accepts what the deal form actually sends (empty strings, string numbers)", async () => {
    signInAs(w.rep1);
    const r = await call(deals.POST, {
      method: "POST",
      body: { name: "Form deal", value: "2500", stage: "LEAD", closeDate: "", notes: "", clientId: w.clientA.id, salesRepId: w.rep1.id, partnerId: null },
    });
    expect(r.status).toBe(201);
    const d = await prisma.deal.findUnique({ where: { id: r.data.id } });
    expect(d?.closeDate).toBeNull();
    expect(d?.notes).toBeNull();
  });

  it("unknown deal id is 404 for admin", async () => {
    signInAs(w.admin);
    expect((await call(dealById.GET, { params: { id: "nope" } })).status).toBe(404);
    expect((await call(dealById.PUT, { method: "PUT", params: { id: "nope" }, body: {} })).status).toBe(404);
  });
});

describe("clients and contacts", () => {
  it("partner only sees clients on their deals", async () => {
    signInAs(w.p1User);
    const r = await call(clients.GET);
    expect(r.data.map((c: any) => c.id)).toEqual([w.clientA.id]);
    expect((await call(clientById.GET, { params: { id: w.clientB.id } })).status).toBe(404);
  });

  it("partner cannot create, edit or delete clients or contacts", async () => {
    signInAs(w.p1User);
    expect((await call(clients.POST, { method: "POST", body: { name: "X" } })).status).toBe(403);
    expect((await call(clientById.PUT, { method: "PUT", params: { id: w.clientA.id }, body: { name: "X" } })).status).toBe(403);
    const contact = await prisma.contact.findFirstOrThrow({ where: { clientId: w.clientA.id } });
    expect((await call(contacts.POST, { method: "POST", body: { name: "X", clientId: w.clientA.id } })).status).toBe(403);
    expect((await call(contactById.PUT, { method: "PUT", params: { id: contact.id }, body: { name: "X" } })).status).toBe(403);
    expect((await call(contactById.DELETE, { method: "DELETE", params: { id: contact.id } })).status).toBe(403);
  });

  it("client detail shows a rep only their own deals", async () => {
    await prisma.deal.create({ data: { name: "Rep2 on A", clientId: w.clientA.id, salesRepId: w.rep2.id } });
    signInAs(w.rep1);
    const r = await call(clientById.GET, { params: { id: w.clientA.id } });
    expect(r.data.deals.map((d: any) => d.id)).toEqual([w.dealRep1.id]);
  });

  it("only admin deletes clients", async () => {
    signInAs(w.rep1);
    expect((await call(clientById.DELETE, { method: "DELETE", params: { id: w.clientA.id } })).status).toBe(403);
    signInAs(w.admin);
    expect((await call(clientById.DELETE, { method: "DELETE", params: { id: w.clientA.id } })).status).toBe(200);
  });

  it("client form payload with empty strings saves nulls; extra fields ignored", async () => {
    signInAs(w.rep1);
    const r = await call(clients.POST, { method: "POST", body: { name: "  New Co ", address: "", phone: "", website: "", id: "forced", createdAt: "1999-01-01" } });
    expect(r.status).toBe(201);
    expect(r.data.name).toBe("New Co");
    expect(r.data.address).toBeNull();
    expect(r.data.id).not.toBe("forced");
  });

  it("contact needs a valid email and cannot be moved to another client by update", async () => {
    signInAs(w.rep1);
    expect((await call(contacts.POST, { method: "POST", body: { name: "C", clientId: w.clientA.id, email: "nope" } })).status).toBe(400);
    const contact = await prisma.contact.findFirstOrThrow({ where: { clientId: w.clientA.id } });
    await call(contactById.PUT, { method: "PUT", params: { id: contact.id }, body: { clientId: w.clientB.id, name: "Alice 2" } });
    const after = await prisma.contact.findUniqueOrThrow({ where: { id: contact.id } });
    expect(after.clientId).toBe(w.clientA.id);
    expect(after.name).toBe("Alice 2");
  });
});

describe("partners", () => {
  it("partner sees only their own partner record", async () => {
    signInAs(w.p1User);
    const r = await call(partners.GET);
    expect(r.data.map((p: any) => p.id)).toEqual([w.partner1.id]);
  });
  it("only admin can create or edit partners; cannot hijack userId", async () => {
    signInAs(w.rep1);
    expect((await call(partners.POST, { method: "POST", body: { name: "X" } })).status).toBe(403);
    signInAs(w.admin);
    const r = await call(partnerById.PUT, { method: "PUT", params: { id: w.partner1.id }, body: { commissionRate: "15", userId: w.rep1.id } });
    expect(r.status).toBe(200);
    expect(r.data.commissionRate).toBe(15);
    expect(r.data.userId).toBe(w.p1User.id);
  });
  it("duplicate partner email is a 409, not a crash", async () => {
    signInAs(w.admin);
    expect((await call(partners.POST, { method: "POST", body: { name: "Dup", email: "p1co@test.local" } })).status).toBe(409);
  });
});

describe("commissions", () => {
  it("partner sees only their own commissions", async () => {
    signInAs(w.p2User);
    const r = await call(commissions.GET);
    expect(r.data.map((c: any) => c.id)).toEqual([w.commission2.id]);
  });
  it("rep sees commissions on their deals only", async () => {
    signInAs(w.rep1);
    const r = await call(commissions.GET);
    expect(r.data.map((c: any) => c.id)).toEqual([w.commission1.id]);
  });
  it("rep cannot approve or mark paid; admin can", async () => {
    signInAs(w.rep1);
    expect((await call(commissionById.PUT, { method: "PUT", params: { id: w.commission1.id }, body: { status: "Paid" } })).status).toBe(403);
    signInAs(w.admin);
    const r = await call(commissionById.PUT, { method: "PUT", params: { id: w.commission1.id }, body: { status: "Paid", payoutDate: "2026-12-01" } });
    expect(r.status).toBe(200);
    expect(r.data.status).toBe("Paid");
  });
  it("rep-created commission is forced to Pending and must be on their deal", async () => {
    signInAs(w.rep1);
    const r = await call(commissions.POST, { method: "POST", body: { dealId: w.dealRep1.id, partnerId: w.partner1.id, amount: "250", status: "Paid" } });
    expect(r.status).toBe(201);
    expect(r.data.status).toBe("Pending");
    expect((await call(commissions.POST, { method: "POST", body: { dealId: w.dealRep2.id, partnerId: w.partner2.id, amount: 1 } })).status).toBe(404);
  });
  it("partner cannot create, edit or delete commissions", async () => {
    signInAs(w.p1User);
    expect((await call(commissions.POST, { method: "POST", body: { dealId: w.dealRep1.id, partnerId: w.partner1.id, amount: 99999 } })).status).toBe(403);
    expect((await call(commissionById.PUT, { method: "PUT", params: { id: w.commission1.id }, body: { amount: 99999 } })).status).toBe(403);
    expect((await call(commissionById.DELETE, { method: "DELETE", params: { id: w.commission1.id } })).status).toBe(403);
  });
});

describe("tasks and activities", () => {
  it("rep sees and edits only their own tasks", async () => {
    signInAs(w.rep1);
    const r = await call(tasks.GET);
    expect(r.data.map((t: any) => t.id)).toEqual([w.task1.id]);
    expect((await call(taskById.PUT, { method: "PUT", params: { id: w.task2.id }, body: { completed: true } })).status).toBe(404);
    expect((await call(taskById.DELETE, { method: "DELETE", params: { id: w.task2.id } })).status).toBe(404);
    expect((await call(taskById.PUT, { method: "PUT", params: { id: w.task1.id }, body: { completed: true } })).status).toBe(200);
  });
  it("task form payload works and can't be assigned to a partner", async () => {
    signInAs(w.rep1);
    const ok = await call(tasks.POST, { method: "POST", body: { title: "T", description: "", assigneeId: w.rep2.id, dealId: null, priority: "HIGH", dueDate: "2026-12-20" } });
    expect(ok.status).toBe(201);
    expect((await call(tasks.POST, { method: "POST", body: { title: "T", assigneeId: w.p1User.id } })).status).toBe(400);
    expect((await call(tasks.POST, { method: "POST", body: { title: "T", dealId: w.dealRep2.id } })).status).toBe(404);
  });
  it("assigner can still see a task they gave to someone else", async () => {
    signInAs(w.rep1);
    const created = await call(tasks.POST, { method: "POST", body: { title: "For rep2", assigneeId: w.rep2.id } });
    const r = await call(tasks.GET);
    expect(r.data.map((t: any) => t.id)).toContain(created.data.id);
  });
  it("partners have no task access", async () => {
    signInAs(w.p1User);
    expect((await call(tasks.GET)).status).toBe(403);
    expect((await call(tasks.POST, { method: "POST", body: { title: "T" } })).status).toBe(403);
  });
  it("activity can only be logged on a deal you can see, and as yourself", async () => {
    signInAs(w.rep1);
    expect((await call(activities.POST, { method: "POST", body: { dealId: w.dealRep2.id, notes: "x" } })).status).toBe(404);
    const r = await call(activities.POST, { method: "POST", body: { dealId: w.dealRep1.id, type: "CALL", notes: "called", userId: w.admin.id } });
    expect(r.status).toBe(201);
    expect(r.data.userId).toBe(w.rep1.id);
    signInAs(w.p1User);
    expect((await call(activities.POST, { method: "POST", body: { dealId: w.dealRep1.id, notes: "x" } })).status).toBe(403);
  });
});

describe("revenue, users and dashboard", () => {
  it("revenue is admin-only", async () => {
    signInAs(w.rep1);
    expect((await call(revenue.GET, { url: "http://localhost/api/revenue?year=2026" })).status).toBe(403);
    signInAs(w.p1User);
    expect((await call(revenue.GET)).status).toBe(403);
  });
  it("admin upserts revenue for a month without duplicates; bad year falls back", async () => {
    signInAs(w.admin);
    await call(revenue.POST, { method: "POST", body: { year: 2026, month: 3, amount: 100, clientId: null } });
    await call(revenue.POST, { method: "POST", body: { year: 2026, month: 3, amount: 250, clientId: null } });
    const rows = await prisma.revenueEntry.findMany({ where: { year: 2026, month: 3 } });
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(250);
    expect((await call(revenue.POST, { method: "POST", body: { year: 2026, month: 13, amount: 1 } })).status).toBe(400);
    expect((await call(revenue.GET, { url: "http://localhost/api/revenue?year=abc" })).status).toBe(200);
  });
  it("partners cannot list staff users", async () => {
    signInAs(w.p1User);
    expect((await call(users.GET)).status).toBe(403);
    signInAs(w.rep1);
    const r = await call(users.GET);
    expect(r.data.every((u: any) => u.role !== "PARTNER")).toBe(true);
  });
  it("dashboard totals are scoped per role", async () => {
    signInAs(w.rep1);
    expect((await call(dashboard.GET)).data.totalDeals).toBe(1);
    signInAs(w.admin);
    const a = (await call(dashboard.GET)).data;
    expect(a.totalDeals).toBe(2);
    expect(a.commissionSummary.length).toBeGreaterThan(0);
    signInAs(w.p2User);
    const p = (await call(dashboard.GET)).data;
    expect(p.totalDeals).toBe(1);
    expect(p.commissionSummary).toEqual([]);
  });
});

describe("skeptic review fixes", () => {
  it("reps get partner names but not their commission rates; partners don't get deal probability", async () => {
    signInAs(w.rep1);
    const r = await call(partners.GET);
    expect(r.status).toBe(200);
    expect(r.data.length).toBeGreaterThan(0);
    expect(r.data[0].name).toBeDefined();
    expect(r.data[0].commissionRate).toBeUndefined();
    expect(r.data[0].commissionType).toBeUndefined();
    signInAs(w.admin);
    expect((await call(partners.GET)).data[0].commissionRate).toBeDefined();
    signInAs(w.p1User);
    const d = await call(deals.GET);
    expect(d.data.length).toBeGreaterThan(0);
    expect(d.data[0].probability).toBeUndefined();
  });

  it("partners get no internal notes or fields through the client endpoint", async () => {
    await prisma.deal.update({ where: { id: w.dealRep1.id }, data: { notes: "cut their rate", customFields: { secret: "x" } } });
    signInAs(w.p1User);
    const r = await call(clientById.GET, { params: { id: w.clientA.id } });
    expect(r.status).toBe(200);
    expect(r.data.deals[0].notes).toBeUndefined();
    expect(r.data.deals[0].customFields).toBeUndefined();
    expect(r.data.deals[0].probability).toBeUndefined();
  });

  it("deals and clients with paid commissions or accepted proposals can't be deleted", async () => {
    await prisma.commission.update({ where: { id: w.commission1.id }, data: { status: "Paid" } });
    signInAs(w.rep1);
    expect((await call(dealById.DELETE, { method: "DELETE", params: { id: w.dealRep1.id } })).status).toBe(409);
    signInAs(w.admin);
    expect((await call(clientById.DELETE, { method: "DELETE", params: { id: w.clientA.id } })).status).toBe(409);
    await prisma.proposal.create({ data: { dealId: w.dealRep2.id, title: "Signed", status: "ACCEPTED", createdById: w.admin.id } });
    expect((await call(dealById.DELETE, { method: "DELETE", params: { id: w.dealRep2.id } })).status).toBe(409);
    expect(await prisma.commission.count({ where: { id: w.commission1.id } })).toBe(1);
  });

  it("two stage changes at once: only one applies, the other gets 409", async () => {
    signInAs(w.admin);
    const [a, b] = await Promise.all([
      call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "WON" } }),
      call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "LOST" } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const d = await prisma.deal.findUniqueOrThrow({ where: { id: w.dealRep1.id } });
    const auto = await prisma.commission.count({ where: { autoKey: `won:${w.dealRep1.id}` } });
    expect(auto).toBe(d.stage === "WON" ? 1 : 0);
  });
});

