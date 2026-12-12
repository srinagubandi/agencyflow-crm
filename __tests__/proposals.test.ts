import { call, prisma, seedWorld, signInAs } from "./helpers";
import * as proposals from "@/app/api/proposals/route";
import * as byId from "@/app/api/proposals/[id]/route";
import * as send from "@/app/api/proposals/[id]/send/route";
import * as dup from "@/app/api/proposals/[id]/duplicate/route";
import * as pub from "@/app/api/public/proposals/[token]/route";
import * as timeline from "@/app/api/timeline/route";
import { totals, isExpired } from "@/lib/proposals";

let w: Awaited<ReturnType<typeof seedWorld>>;
beforeEach(async () => { w = await seedWorld(); signInAs(w.admin); });
afterAll(async () => { await prisma.$disconnect(); });

const items = [
  { description: "Website build", quantity: 1, unitPrice: 5000 },
  { description: "Photos", quantity: 3, unitPrice: 250.5 },
  { description: "SEO retainer", quantity: 1, unitPrice: 1200, recurring: true },
];
const create = (body: any = {}) => call(proposals.POST, { method: "POST", body: { dealId: w.dealRep1.id, title: "Growth plan", items, discount: 500, ...body } });
const tokenOf = (link: string) => link.split("/p/")[1];
const view = (token: string) => call(pub.GET, { params: { token }, url: `http://localhost/api/public/proposals/${token}` });
const respond = (token: string, body: any) => call(pub.POST, { method: "POST", params: { token }, body });
async function sent(body: any = {}) {
  const p = await create(body);
  const s = await call(send.POST, { method: "POST", params: { id: p.data.id } });
  expect(s.status).toBe(200);
  return { id: p.data.id as string, token: tokenOf(s.data.link) };
}

describe("totals", () => {
  it("discount applies to one-time only and never below zero", () => {
    expect(totals(items.map((i) => ({ recurring: false, ...i })), 500)).toEqual({ oneTimeGross: 5751.5, appliedDiscount: 500, oneTimeTotal: 5251.5, monthlyTotal: 1200 });
    expect(totals([{ description: "x", quantity: 1, unitPrice: 100, recurring: false }], 999).oneTimeTotal).toBe(0);
  });
  it("valid through the whole last day", () => {
    const p = { validUntil: new Date("2026-03-10T00:00:00Z") };
    expect(isExpired(p, new Date("2026-03-10T23:59:00Z"))).toBe(false);
    expect(isExpired(p, new Date("2026-03-11T00:00:01Z"))).toBe(true);
  });
});

describe("proposal lifecycle", () => {
  it("draft -> sent -> client views and accepts; everyone is told", async () => {
    const p = await create();
    expect(p.status).toBe(201);
    expect(p.data).toMatchObject({ status: "DRAFT", oneTimeTotal: 5251.5, monthlyTotal: 1200 });
    const { token } = await (async () => { const s = await call(send.POST, { method: "POST", params: { id: p.data.id } }); return { token: tokenOf(s.data.link) }; })();
    const stored = await prisma.proposal.findUniqueOrThrow({ where: { id: p.data.id } });
    expect(stored.linkHash).not.toContain(token); // only the hash is stored
    const v = await view(token);
    expect(v.status).toBe(200);
    expect(v.data).toMatchObject({ title: "Growth plan", clientName: "Client A", status: "SENT", oneTimeTotal: 5251.5, expired: false });
    expect(JSON.stringify(v.data)).not.toMatch(/dealId|salesRep|createdById|linkHash/);
    expect((await prisma.proposal.findUniqueOrThrow({ where: { id: p.data.id } })).viewedAt).not.toBeNull();
    expect(await prisma.notification.count({ where: { userId: w.rep1.id, title: { contains: "opened" } } })).toBe(1);
    await view(token); // second view: no second "opened" notice
    expect(await prisma.notification.count({ where: { userId: w.rep1.id, title: { contains: "opened" } } })).toBe(1);

    const a = await respond(token, { action: "accept", name: "Dr. Alice", agree: true });
    expect(a.data).toEqual({ status: "ACCEPTED" });
    const done = await prisma.proposal.findUniqueOrThrow({ where: { id: p.data.id } });
    expect(done).toMatchObject({ status: "ACCEPTED", responderName: "Dr. Alice" });
    expect(await prisma.notification.count({ where: { title: { contains: "accepted by Dr. Alice" } } })).toBe(2); // rep + admin
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entity: "Proposal", action: "accept" } });
    expect(log).toMatchObject({ actorId: null, actorName: "Dr. Alice (client)" });
    // Answering twice doesn't work.
    expect((await respond(token, { action: "decline" })).status).toBe(409);
  });

  it("acceptance needs a name and the box ticked", async () => {
    const { token } = await sent();
    expect((await respond(token, { action: "accept", name: "", agree: true })).status).toBe(400);
    expect((await respond(token, { action: "accept", name: "Bob", agree: false })).status).toBe(400);
  });

  it("decline records the reason", async () => {
    const { id, token } = await sent();
    await respond(token, { action: "decline", reason: "Too expensive" });
    expect(await prisma.proposal.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "DECLINED", declineReason: "Too expensive" });
  });

  it("expired proposals can't be accepted or sent", async () => {
    const { id, token } = await sent({ validUntil: new Date(Date.now() + 86400000).toISOString().slice(0, 10) });
    await prisma.proposal.update({ where: { id }, data: { validUntil: new Date("2020-01-01") } });
    expect((await view(token)).data.expired).toBe(true);
    expect((await respond(token, { action: "accept", name: "A", agree: true })).status).toBe(410);
    const draft = await create({ validUntil: "2020-01-01" });
    expect((await call(send.POST, { method: "POST", params: { id: draft.data.id } })).status).toBe(400);
  });

  it("editing a sent proposal turns it back to a draft and kills the link", async () => {
    const { id, token } = await sent();
    const u = await call(byId.PUT, { method: "PUT", params: { id }, body: { items: [{ description: "Cheaper", quantity: 1, unitPrice: 100 }] } });
    expect(u.data).toMatchObject({ status: "DRAFT", hasLink: false, oneTimeTotal: 0 }); // discount 500 > 100
    expect((await view(token)).status).toBe(404);
    // Re-sending gives a new, working link.
    const s = await call(send.POST, { method: "POST", params: { id } });
    expect((await view(tokenOf(s.data.link))).status).toBe(200);
  });

  it("'new link' on a sent proposal revokes the old link", async () => {
    const { id, token } = await sent();
    const s = await call(send.POST, { method: "POST", params: { id } });
    expect((await view(token)).status).toBe(404);
    expect((await view(tokenOf(s.data.link))).status).toBe(200);
  });

  it("answered proposals are locked; duplicate makes a fresh draft", async () => {
    const { id, token } = await sent();
    await respond(token, { action: "accept", name: "A", agree: true });
    expect((await call(byId.PUT, { method: "PUT", params: { id }, body: { title: "X" } })).status).toBe(409);
    expect((await call(byId.DELETE, { method: "DELETE", params: { id } })).status).toBe(409);
    expect((await call(send.POST, { method: "POST", params: { id } })).status).toBe(409);
    const d = await call(dup.POST, { method: "POST", params: { id } });
    expect(d.data).toMatchObject({ status: "DRAFT", title: "Growth plan", oneTimeTotal: 5251.5 });
    expect(d.data.number).toBeGreaterThan((await prisma.proposal.findUniqueOrThrow({ where: { id } })).number);
  });

  it("can't send an empty proposal; validates items", async () => {
    const p = await create({ items: [] });
    expect((await call(send.POST, { method: "POST", params: { id: p.data.id } })).status).toBe(400);
    expect((await create({ items: [{ description: "x", quantity: 0, unitPrice: 1 }] })).status).toBe(400);
    expect((await create({ items: [{ description: "x", quantity: 1, unitPrice: -1 }] })).status).toBe(400);
  });

  it("client answer racing an edit: only one wins", async () => {
    const { id, token } = await sent();
    const [edit, accept] = await Promise.all([
      call(byId.PUT, { method: "PUT", params: { id }, body: { title: "Changed" } }),
      respond(token, { action: "accept", name: "A", agree: true }),
    ]);
    const final = await prisma.proposal.findUniqueOrThrow({ where: { id } });
    if (final.status === "ACCEPTED") {
      expect(accept.status).toBe(200);
      expect(final.title).toBe("Growth plan"); // the accepted version is the one the client saw
      expect([409, 200]).toContain(edit.status);
    } else {
      expect(final.status).toBe("DRAFT");
      expect(accept.status).not.toBe(200);
    }
  });

  it("bad and unknown links are 404", async () => {
    expect((await view("short")).status).toBe(404);
    expect((await view("x".repeat(43))).status).toBe(404);
  });
});

describe("access", () => {
  it("reps work only on their own deals' proposals; partners can't", async () => {
    signInAs(w.rep2);
    expect((await create()).status).toBe(404);
    signInAs(w.rep1);
    const p = await create();
    expect(p.status).toBe(201);
    signInAs(w.rep2);
    expect((await call(byId.GET, { params: { id: p.data.id } })).status).toBe(404);
    expect((await call(proposals.GET)).data).toEqual([]);
    signInAs(w.p1User);
    expect((await call(proposals.GET)).status).toBe(403);
  });

  it("proposal events show on the deal timeline", async () => {
    const { token } = await sent();
    await view(token);
    await respond(token, { action: "accept", name: "Dr. Alice", agree: true });
    const t = await call(timeline.GET, { url: `http://localhost/api/timeline?dealId=${w.dealRep1.id}` });
    const texts = t.data.filter((e: any) => e.kind === "proposal").map((e: any) => e.text);
    expect(texts).toEqual(expect.arrayContaining([expect.stringMatching(/started/), expect.stringMatching(/sent/), expect.stringMatching(/opened/), expect.stringMatching(/accepted by Dr. Alice/)]));
  });
});
