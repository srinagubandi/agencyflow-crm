import http from "http";
import { AddressInfo } from "net";
import { call, prisma, seedWorld, signInAs } from "./helpers";
import * as sync from "@/app/api/google/sync/route";
import * as events from "@/app/api/google/events/route";
import * as status from "@/app/api/google/status/route";
import { connect, seal, unseal, syncUser } from "@/lib/google";

// A stand-in for Google: token endpoint, Gmail and Calendar.
let server: http.Server;
let G: { refresh: string | null; scope: string; invalidGrant: boolean; messages: any[]; events: any[]; created: any[]; requests: string[] };
const ALL = "openid email https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.events";
beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url!, "http://x");
      G.requests.push(`${req.method} ${url.pathname}${url.search}`);
      const send = (code: number, obj: unknown) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (url.pathname === "/token") {
        const p = new URLSearchParams(body);
        if (p.get("client_secret") !== "secret") return send(401, { error: "invalid_client" });
        if (p.get("grant_type") === "refresh_token") return G.invalidGrant ? send(400, { error: "invalid_grant" }) : send(200, { access_token: "at-" + p.get("refresh_token"), expires_in: 3600 });
        return send(200, { access_token: "at-first", expires_in: 3600, scope: G.scope, ...(G.refresh ? { refresh_token: G.refresh } : {}) });
      }
      if (req.headers.authorization?.startsWith("Bearer at-") !== true) return send(401, { error: { message: "no token" } });
      if (url.pathname === "/gmail/v1/users/me/profile") return send(200, { emailAddress: "rep1@agency.test" });
      if (url.pathname === "/gmail/v1/users/me/messages") return send(200, { messages: G.messages.map((m) => ({ id: m.id })) });
      if (url.pathname.startsWith("/gmail/v1/users/me/messages/")) return send(200, G.messages.find((m) => m.id === url.pathname.split("/").pop()));
      if (url.pathname === "/calendar/v3/calendars/primary/events" && req.method === "GET") return send(200, { items: G.events });
      if (url.pathname === "/calendar/v3/calendars/primary/events" && req.method === "POST") {
        const ev = { ...JSON.parse(body), id: "ev" + (G.created.length + 1), iCalUID: `uid${G.created.length + 1}@google.com`, htmlLink: "https://calendar.google.com/event?eid=x" };
        G.created.push({ ...ev, query: url.search });
        return send(200, ev);
      }
      send(404, { error: { message: "not found" } });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "secret", GOOGLE_TOKEN_URL: base + "/token", GOOGLE_API_URL: base, GOOGLE_REVOKE_URL: base + "/revoke", NEXTAUTH_SECRET: "test-secret" });
});
afterAll(() => server.close());

const msg = (id: string, from: string, to: string, subject: string, messageId = `<${id}@mail>`) => ({
  id, internalDate: String(Date.now() - 3600_000), snippet: "Sounds good &amp; let&#39;s talk",
  payload: { headers: [{ name: "From", value: from }, { name: "To", value: to }, { name: "Subject", value: subject }, { name: "Message-ID", value: messageId }] },
});

let w: Awaited<ReturnType<typeof seedWorld>>;
beforeEach(async () => {
  w = await seedWorld();
  G = { refresh: "rt-1", scope: ALL, invalidGrant: false, messages: [], events: [], created: [], requests: [] };
  await prisma.contact.create({ data: { name: "Client A Owner", email: "Owner@ClientA.test", clientId: w.clientA.id } });
  await prisma.contact.create({ data: { name: "Client B Owner", email: "owner@clientb.test", clientId: w.clientB.id } });
});

describe("Google connection", () => {
  it("encrypts the refresh token and refuses a tampered one", () => {
    const s = seal("secret-token");
    expect(s).not.toContain("secret-token");
    expect(unseal(s)).toBe("secret-token");
    // Flip one bit of the ciphertext (editing the base64 text could leave it unchanged).
    const parts = s.split(".");
    const enc = Buffer.from(parts[2], "base64url"); enc[0] ^= 1; parts[2] = enc.toString("base64url");
    expect(() => unseal(parts.join("."))).toThrow();
  });

  it("connects, storing only an encrypted token", async () => {
    const acct = await connect(w.rep1.id, "code-1");
    expect(acct.email).toBe("rep1@agency.test");
    expect(acct.refreshToken).not.toContain("rt-1");
    expect(unseal(acct.refreshToken)).toBe("rt-1");
  });

  it("needs offline access and both Gmail and Calendar", async () => {
    G.refresh = null;
    await expect(connect(w.rep1.id, "c")).rejects.toThrow(/offline access/);
    G.refresh = "rt"; G.scope = "openid email https://www.googleapis.com/auth/gmail.readonly";
    await expect(connect(w.rep1.id, "c")).rejects.toThrow(/Gmail and Calendar/);
  });

  it("status says what each role can do and never returns the token", async () => {
    await connect(w.rep1.id, "c");
    signInAs(w.rep1);
    const s = (await call(status.GET)).data;
    expect(s).toMatchObject({ configured: true, available: true, connected: true, email: "rep1@agency.test" });
    expect(JSON.stringify(s)).not.toContain("refresh");
    expect(s.redirectUri).toBeUndefined(); // admins only
    signInAs(w.p1User);
    expect((await call(status.GET)).data).toMatchObject({ available: false, connected: false });
    expect((await call(sync.POST, { method: "POST" })).status).toBe(403);
  });
});

describe("Gmail and Calendar sync", () => {
  beforeEach(async () => { await connect(w.rep1.id, "c"); });

  it("logs only mail and meetings with client contacts, on the rep's own deal, once", async () => {
    G.messages = [
      msg("m1", "Owner <owner@clienta.test>", "rep1@agency.test", "Re: proposal"),
      msg("m2", "friend@gmail.test", "rep1@agency.test", "Lunch?"), // not a client: ignored
      msg("m3", "rep1@agency.test", "owner@clientb.test", "Hello B"), // client B is rep2's deal: not visible to rep1
    ];
    G.events = [
      { id: "e1", iCalUID: "u1", summary: "Kickoff", start: { dateTime: new Date(Date.now() - 7200_000).toISOString() }, attendees: [{ email: "owner@clienta.test" }, { email: "rep1@agency.test" }] },
      { id: "e2", iCalUID: "u2", status: "cancelled", summary: "Cancelled", start: { dateTime: new Date().toISOString() }, attendees: [{ email: "owner@clienta.test" }] },
      { id: "e3", iCalUID: "u3", summary: "Dentist", start: { dateTime: new Date().toISOString() }, attendees: [{ email: "me@home.test" }] },
    ];
    signInAs(w.rep1);
    const r = await call(sync.POST, { method: "POST" });
    expect(r.data).toEqual({ emails: 1, meetings: 1 });
    const acts = await prisma.activity.findMany({ where: { externalId: { not: null } }, orderBy: { type: "asc" } });
    expect(acts.map((a) => [a.type, a.dealId])).toEqual([["EMAIL", w.dealRep1.id], ["MEETING", w.dealRep1.id]]);
    expect(acts[0].notes).toContain("Subject: Re: proposal");
    expect(acts[0].notes).toContain("Sounds good & let's talk");
    // Second run: nothing new.
    expect((await call(sync.POST, { method: "POST" })).data).toEqual({ emails: 0, meetings: 0 });
    // The Gmail search only asks about client contacts.
    const q = decodeURIComponent(G.requests.find((x) => x.includes("/messages?"))!);
    expect(q).toContain("owner@clienta.test");
    expect(q).not.toContain("friend@gmail.test");
  });

  it("the same email in two teammates' mailboxes is logged once", async () => {
    G.messages = [msg("m1", "owner@clienta.test", "rep1@agency.test, admin@agency.test", "Shared", "<same@mail>")];
    await syncUser(w.rep1.id);
    await connect(w.admin.id, "c2");
    G.messages = [msg("zz", "owner@clienta.test", "rep1@agency.test, admin@agency.test", "Shared", "<same@mail>")];
    await syncUser(w.admin.id);
    expect(await prisma.activity.count({ where: { type: "EMAIL" } })).toBe(1);
  });

  it("auto sync runs at most every 15 minutes", async () => {
    signInAs(w.rep1);
    expect((await call(sync.POST, { method: "POST", url: "http://localhost/api/google/sync?auto=1" })).data).toEqual({ emails: 0, meetings: 0 });
    expect((await call(sync.POST, { method: "POST", url: "http://localhost/api/google/sync?auto=1" })).data).toEqual({ skipped: "recent" });
  });

  it("revoked access is reported and stops auto sync", async () => {
    G.invalidGrant = true;
    signInAs(w.rep1);
    const r = await call(sync.POST, { method: "POST" });
    expect(r.status).toBe(409);
    expect((await prisma.googleAccount.findUniqueOrThrow({ where: { userId: w.rep1.id } })).lastError).toMatch(/Connect again/);
    expect((await call(sync.POST, { method: "POST", url: "http://localhost/api/google/sync?auto=1" })).data).toEqual({ skipped: "recent" });
  });
});

describe("Send a calendar invite from a deal", () => {
  beforeEach(async () => { await connect(w.rep1.id, "c"); });
  const body = (dealId: string) => ({ dealId, title: "Meeting: Client A", start: new Date(Date.now() + 86400_000).toISOString(), minutes: 30, guests: ["owner@clienta.test"] });

  it("creates the event with invites sent and logs it on the deal", async () => {
    signInAs(w.rep1);
    const r = await call(events.POST, { method: "POST", body: body(w.dealRep1.id) });
    expect(r.status).toBe(201);
    expect(G.created[0].query).toContain("sendUpdates=all");
    expect(G.created[0].attendees).toEqual([{ email: "owner@clienta.test" }]);
    expect(await prisma.activity.count({ where: { dealId: w.dealRep1.id, type: "MEETING" } })).toBe(1);
  });

  it("can't be used on another rep's deal, by a partner, or for a time in the past", async () => {
    signInAs(w.rep1);
    expect((await call(events.POST, { method: "POST", body: body(w.dealRep2.id) })).status).toBe(404);
    expect((await call(events.POST, { method: "POST", body: { ...body(w.dealRep1.id), start: "2020-01-01T10:00:00Z" } })).status).toBe(400);
    signInAs(w.p1User);
    expect((await call(events.POST, { method: "POST", body: body(w.dealRep1.id) })).status).toBe(403);
    expect(G.created).toHaveLength(0);
  });
});
