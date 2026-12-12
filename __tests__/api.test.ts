import http from "http";
import { AddressInfo } from "net";
import { createHmac } from "crypto";

// Requests in these tests can carry an Authorization header.
let mockAuth: string | null = null;
jest.mock("next/headers", () => ({ headers: () => new Headers(mockAuth ? { authorization: mockAuth } : {}) }));

import { call, prisma, seedWorld, signInAs } from "./helpers";
import * as keys from "@/app/api/api-keys/route";
import * as keyById from "@/app/api/api-keys/[id]/route";
import * as hooks from "@/app/api/webhooks/route";
import * as hookById from "@/app/api/webhooks/[id]/route";
import * as hookTest from "@/app/api/webhooks/[id]/test/route";
import * as deals from "@/app/api/deals/route";
import * as dealById from "@/app/api/deals/[id]/route";
import * as leads from "@/app/api/leads/route";
import * as leadById from "@/app/api/leads/[id]/route";
import * as invites from "@/app/api/team/invites/route";
import * as account from "@/app/api/account/route";
import { assertSafeUrl, flushWebhooks, safeLookup } from "@/lib/webhooks";

let w: Awaited<ReturnType<typeof seedWorld>>;
let server: http.Server;
let received: { headers: http.IncomingHttpHeaders; body: string }[] = [];
let reply = 200;
let base = "";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => { received.push({ headers: req.headers, body }); res.statusCode = reply; res.end("ok"); });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { server.close(); await prisma.$disconnect(); });
beforeEach(async () => {
  w = await seedWorld(); signInAs(w.admin); mockAuth = null; received = []; reply = 200;
  process.env.WEBHOOK_ALLOW_HTTP = "true"; process.env.WEBHOOK_ALLOW_PRIVATE = "true";
});

async function newKey() {
  const r = await call(keys.POST, { method: "POST", body: { name: "Zapier" } });
  expect(r.status).toBe(201);
  return r.data.token as string;
}
const asKey = (token: string) => { signInAs(null); mockAuth = `Bearer ${token}`; };

describe("API keys", () => {
  it("a key works without a session and acts as its admin; only the hash is stored", async () => {
    const token = await newKey();
    expect(token).toMatch(/^crm_[A-Za-z0-9]{8}_/);
    const stored = await prisma.apiKey.findFirstOrThrow();
    expect(JSON.stringify(stored)).not.toContain(token.split("_")[2]);
    asKey(token);
    const list = await call(deals.GET);
    expect(list.status).toBe(200);
    expect(list.data).toHaveLength(2);
    const created = await call(deals.POST, { method: "POST", body: { name: "Via API", clientId: w.clientA.id } });
    expect(created.status).toBe(201);
    expect(created.data.salesRepId).toBe(w.admin.id);
    expect((await prisma.apiKey.findFirstOrThrow()).lastUsedAt).not.toBeNull();
    // The listing never shows the key itself.
    signInAs(w.admin); mockAuth = null;
    expect(JSON.stringify((await call(keys.GET)).data)).not.toContain(token);
  });

  it("wrong, malformed and revoked keys are 401", async () => {
    const token = await newKey();
    asKey(token.slice(0, -1) + (token.endsWith("A") ? "B" : "A"));
    expect((await call(deals.GET)).status).toBe(401);
    asKey("not-a-key");
    expect((await call(deals.GET)).status).toBe(401);
    signInAs(w.admin); mockAuth = null;
    const id = (await prisma.apiKey.findFirstOrThrow()).id;
    expect((await call(keyById.DELETE, { method: "DELETE", params: { id } })).status).toBe(200);
    asKey(token);
    expect((await call(deals.GET)).status).toBe(401);
  });

  it("stops working when its admin is deactivated or demoted", async () => {
    const token = await newKey();
    await prisma.user.update({ where: { id: w.admin.id }, data: { role: "SALES_REP" } });
    asKey(token);
    expect((await call(deals.GET)).status).toBe(401);
    await prisma.user.update({ where: { id: w.admin.id }, data: { role: "ADMIN", active: false } });
    expect((await call(deals.GET)).status).toBe(401);
  });

  it("a key can't manage keys, webhooks, the team or passwords", async () => {
    const token = await newKey();
    asKey(token);
    expect((await call(keys.POST, { method: "POST", body: { name: "x" } })).status).toBe(403);
    expect((await call(keys.GET)).status).toBe(403);
    expect((await call(hooks.POST, { method: "POST", body: { url: base, events: ["deal.won"] } })).status).toBe(403);
    expect((await call(invites.POST, { method: "POST", body: { email: "new@x.test", role: "ADMIN" } })).status).toBe(403);
    expect((await call(account.PUT, { method: "PUT", body: { name: "Hacked" } })).status).toBe(403);
  });

  it("only admins create keys", async () => {
    signInAs(w.rep1);
    expect((await call(keys.POST, { method: "POST", body: { name: "x" } })).status).toBe(403);
  });
});

describe("webhooks", () => {
  const addHook = async (events: string[]) => {
    const r = await call(hooks.POST, { method: "POST", body: { url: base + "/hook", events } });
    expect(r.status).toBe(201);
    return r.data as { id: string; secret: string };
  };

  it("delivers subscribed events with a valid signature, and skips others", async () => {
    const h = await addHook(["deal.won", "deal.created"]);
    await call(deals.POST, { method: "POST", body: { name: "Hooked", clientId: w.clientA.id } });
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "PROPOSAL" } }); // stage_changed: not subscribed
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "WON" } });
    await flushWebhooks();
    const events = received.map((r) => r.headers["x-crm-event"]);
    expect(events.sort()).toEqual(["deal.created", "deal.won"]);
    for (const r of received) {
      const ts = r.headers["x-crm-timestamp"] as string;
      const expected = "sha256=" + createHmac("sha256", h.secret).update(`${ts}.${r.body}`).digest("hex");
      expect(r.headers["x-crm-signature"]).toBe(expected);
    }
    const won = JSON.parse(received.find((r) => r.headers["x-crm-event"] === "deal.won")!.body);
    expect(won.data).toMatchObject({ id: w.dealRep1.id, from: "PROPOSAL", to: "WON", value: 10000 });
  });

  it("lead and commission events fire", async () => {
    await addHook(["lead.submitted", "lead.accepted", "commission.created"]);
    signInAs(w.p1User);
    const lead = await call(leads.POST, { method: "POST", body: { companyName: "Hook Lead" } });
    signInAs(w.admin);
    await call(leadById.POST, { method: "POST", params: { id: lead.data.id }, body: { action: "accept" } });
    await call(dealById.PUT, { method: "PUT", params: { id: w.dealRep1.id }, body: { stage: "WON" } }); // partner 1: 10% on won
    await flushWebhooks();
    expect(received.map((r) => r.headers["x-crm-event"]).sort()).toEqual(["commission.created", "lead.accepted", "lead.submitted"]);
  });

  it("records failures, and pauses a hook after 20 in a row", async () => {
    const h = await addHook(["deal.created"]);
    reply = 500;
    await call(hookTest.POST, { method: "POST", params: { id: h.id } });
    let hook = await prisma.webhook.findUniqueOrThrow({ where: { id: h.id } });
    expect(hook).toMatchObject({ lastStatus: 500, lastError: "HTTP 500", failureCount: 1, active: true });
    await prisma.webhook.update({ where: { id: h.id }, data: { failureCount: 19 } });
    await call(hookTest.POST, { method: "POST", params: { id: h.id } });
    hook = await prisma.webhook.findUniqueOrThrow({ where: { id: h.id } });
    expect(hook.active).toBe(false);
    received = [];
    await call(deals.POST, { method: "POST", body: { name: "Not sent", clientId: w.clientA.id } });
    await flushWebhooks();
    expect(received).toHaveLength(0);
    // Resuming clears the failure count; a success also resets it.
    reply = 200;
    await call(hookById.PUT, { method: "PUT", params: { id: h.id }, body: { active: true } });
    expect((await call(hookTest.POST, { method: "POST", params: { id: h.id } })).data).toMatchObject({ ok: true, status: 200 });
    expect((await prisma.webhook.findUniqueOrThrow({ where: { id: h.id } })).failureCount).toBe(0);
  });

  it("keeps only the last 20 deliveries", async () => {
    const h = await addHook(["deal.created"]);
    for (let i = 0; i < 23; i++) await call(hookTest.POST, { method: "POST", params: { id: h.id } });
    expect(await prisma.webhookDelivery.count({ where: { webhookId: h.id } })).toBe(20);
  });

  it("secret is shown in full only at creation and when rotated", async () => {
    const h = await addHook(["deal.created"]);
    const list = await call(hooks.GET);
    expect(list.data.webhooks[0].secret).not.toBe(h.secret);
    expect(list.data.webhooks[0].secret.endsWith("…")).toBe(true);
    const rotated = await call(hookById.PUT, { method: "PUT", params: { id: h.id }, body: { rotateSecret: true } });
    expect(rotated.data.secret).toMatch(/^whsec_/);
    expect(rotated.data.secret).not.toBe(h.secret);
  });

  it("rejects unknown events and unsafe URLs", async () => {
    expect((await call(hooks.POST, { method: "POST", body: { url: base, events: ["deal.exploded"] } })).status).toBe(400);
    process.env.WEBHOOK_ALLOW_PRIVATE = "false"; process.env.WEBHOOK_ALLOW_HTTP = "false";
    expect((await call(hooks.POST, { method: "POST", body: { url: base, events: ["deal.won"] } })).data.error).toMatch(/https/);
    for (const u of ["https://127.0.0.1/x", "https://localhost/x", "https://10.1.2.3/", "https://169.254.169.254/latest", "https://[::1]/", "https://192.168.0.5", "https://user:pw@example.com/"]) {
      await expect(assertSafeUrl(u)).rejects.toThrow();
    }
    // IPv4 wrapped in IPv6 (the URL parser rewrites ::ffff:127.0.0.1 as ::ffff:7f00:1), NAT64 and 6to4.
    for (const u of ["https://[::ffff:127.0.0.1]/", "https://[::ffff:a9fe:a9fe]/", "https://[64:ff9b::a00:1]/", "https://[2002:7f00:1::]/", "https://2130706433/"]) {
      await expect(assertSafeUrl(u)).rejects.toThrow();
    }
    // The connection's own lookup refuses private answers too (DNS rebinding).
    const err = await new Promise((r) => safeLookup("localhost", {}, (e) => r(e)));
    expect(String(err)).toMatch(/public addresses/);
    await expect(assertSafeUrl("https://93.184.216.34/hook")).resolves.toBeTruthy();
  });

  it("a slow receiver doesn't slow the request", async () => {
    const slow = http.createServer(() => { /* never answers */ });
    await new Promise<void>((r) => slow.listen(0, "127.0.0.1", () => r()));
    await prisma.webhook.create({ data: { url: `http://127.0.0.1:${(slow.address() as AddressInfo).port}/`, events: ["deal.created"], secret: "s" } });
    const t = Date.now();
    await call(deals.POST, { method: "POST", body: { name: "Fast", clientId: w.clientA.id } });
    expect(Date.now() - t).toBeLessThan(2000);
    await flushWebhooks(); // times out after 5s and records it
    expect((await prisma.webhook.findFirstOrThrow({ where: { secret: "s" } })).lastError).toMatch(/Timed out/);
    slow.closeAllConnections?.(); slow.close();
  }, 15000);

  it("admin only", async () => {
    signInAs(w.rep1);
    expect((await call(hooks.GET)).status).toBe(403);
  });
});
