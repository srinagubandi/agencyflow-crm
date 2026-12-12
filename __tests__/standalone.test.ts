import bcrypt from "bcryptjs";
import { call, prisma, resetData, seedWorld, signInAs } from "./helpers";
import * as setup from "@/app/api/setup/route";
import * as settings from "@/app/api/settings/route";
import * as publicSettings from "@/app/api/settings/public/route";
import * as team from "@/app/api/team/route";
import * as invites from "@/app/api/team/invites/route";
import * as inviteById from "@/app/api/team/invites/[id]/route";
import * as inviteResend from "@/app/api/team/invites/[id]/resend/route";
import * as teamUser from "@/app/api/team/users/[id]/route";
import * as resetLink from "@/app/api/team/users/[id]/reset-link/route";
import * as acceptInvite from "@/app/api/invites/[token]/route";
import * as forgot from "@/app/api/password/forgot/route";
import * as reset from "@/app/api/password/reset/route";
import * as account from "@/app/api/account/route";
import * as deals from "@/app/api/deals/route";

const realAuth = jest.requireActual("@/lib/auth") as typeof import("@/lib/auth");
const tokenOf = (link: string) => link.split("/").pop()!;
const PW = "correct-horse-1";

afterAll(async () => { await prisma.$disconnect(); });
afterEach(() => { delete process.env.RESEND_API_KEY; delete process.env.EMAIL_FROM; jest.restoreAllMocks(); });

describe("first-run setup", () => {
  beforeEach(async () => { await resetData(); signInAs(null); });

  it("is offered only on an empty database and creates the first admin", async () => {
    expect((await call(setup.GET)).data.needsSetup).toBe(true);
    const r = await call(setup.POST, { method: "POST", body: { agencyName: "Propel", name: "Sri", email: "Sri@Example.com", password: PW } });
    expect(r.status).toBe(201);
    const u = await prisma.user.findFirstOrThrow();
    expect(u.role).toBe("ADMIN");
    expect(u.email).toBe("sri@example.com");
    expect(await bcrypt.compare(PW, u.password!)).toBe(true);
    expect((await call(publicSettings.GET)).data.agencyName).toBe("Propel");
    expect((await call(setup.GET)).data.needsSetup).toBe(false);
  });

  it("can't be used again to create a second admin", async () => {
    await call(setup.POST, { method: "POST", body: { agencyName: "A", name: "A", email: "a@x.com", password: PW } });
    const again = await call(setup.POST, { method: "POST", body: { agencyName: "Evil", name: "E", email: "e@x.com", password: PW } });
    expect(again.status).toBe(409);
    expect(await prisma.user.count()).toBe(1);
    expect((await call(publicSettings.GET)).data.agencyName).toBe("A");
  });

  it("lets only one of several simultaneous setup attempts win", async () => {
    const results = await Promise.all([1, 2, 3, 4, 5].map((i) =>
      call(setup.POST, { method: "POST", body: { agencyName: `A${i}`, name: "N", email: `n${i}@x.com`, password: PW } })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await prisma.user.count()).toBe(1);
  });

  it("rejects weak passwords and bad emails", async () => {
    expect((await call(setup.POST, { method: "POST", body: { agencyName: "A", name: "N", email: "a@x.com", password: "short" } })).status).toBe(400);
    expect((await call(setup.POST, { method: "POST", body: { agencyName: "A", name: "N", email: "nope", password: PW } })).status).toBe(400);
    expect(await prisma.user.count()).toBe(0);
  });

  it("defaults to a neutral name before setup", async () => {
    expect((await call(publicSettings.GET)).data).toEqual({ agencyName: "CRM", logoData: null });
  });
});

describe("sign-in", () => {
  let w: Awaited<ReturnType<typeof seedWorld>>;
  beforeEach(async () => {
    w = await seedWorld();
    await prisma.user.update({ where: { id: w.rep1.id }, data: { password: await bcrypt.hash(PW, 4) } });
  });

  it("accepts the right password, any email casing", async () => {
    expect(await realAuth.verifyLogin("REP1@test.local ", PW)).toMatchObject({ id: w.rep1.id });
  });
  it("rejects a wrong password and deactivated users", async () => {
    expect(await realAuth.verifyLogin("rep1@test.local", "wrong-password")).toBeNull();
    await prisma.user.update({ where: { id: w.rep1.id }, data: { active: false } });
    expect(await realAuth.verifyLogin("rep1@test.local", PW)).toBeNull();
  });
  it("locks out after repeated failures", async () => {
    for (let i = 0; i < 8; i++) await realAuth.verifyLogin("locked@test.local", "x");
    await expect(realAuth.verifyLogin("locked@test.local", "x")).rejects.toThrow(/Too many/);
  });
  it("a password reset ends sessions issued before it", async () => {
    const jwt = realAuth.authOptions.callbacks!.jwt! as any;
    const user = await realAuth.verifyLogin("rep1@test.local", PW);
    let token = await jwt({ token: {}, user });
    expect(token.disabled).toBe(false);
    const { tokenHash, token: raw } = require("@/lib/tokens").newToken();
    await prisma.passwordResetToken.create({ data: { userId: w.rep1.id, tokenHash, expiresAt: new Date(Date.now() + 60_000) } });
    const reset = require("@/app/api/password/reset/route");
    expect((await call(reset.POST, { method: "POST", body: { token: raw, password: "a-brand-new-pass" } })).status).toBe(200);
    token = await jwt({ token });
    expect(token.disabled).toBe(true);
    const fresh = await jwt({ token: {}, user: await realAuth.verifyLogin("rep1@test.local", "a-brand-new-pass") });
    expect(fresh.disabled).toBe(false);
  });
  it("session picks up role changes and deactivation on the next request", async () => {
    const jwt = realAuth.authOptions.callbacks!.jwt! as any;
    let token = await jwt({ token: {}, user: { id: w.rep1.id } });
    expect(token.role).toBe("SALES_REP");
    await prisma.user.update({ where: { id: w.rep1.id }, data: { role: "ADMIN" } });
    token = await jwt({ token });
    expect(token.role).toBe("ADMIN");
    await prisma.user.update({ where: { id: w.rep1.id }, data: { active: false } });
    token = await jwt({ token });
    expect(token.disabled).toBe(true);
    const session = await (realAuth.authOptions.callbacks!.session as any)({ session: { user: { name: "x" } }, token });
    expect(session.user.role).toBeUndefined();
  });
});

describe("settings", () => {
  let w: Awaited<ReturnType<typeof seedWorld>>;
  beforeEach(async () => { w = await seedWorld(); });
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

  it("only admins can change name and logo", async () => {
    signInAs(w.rep1);
    expect((await call(settings.PUT, { method: "PUT", body: { agencyName: "X" } })).status).toBe(403);
    signInAs(w.admin);
    const r = await call(settings.PUT, { method: "PUT", body: { agencyName: "Health Co", logoData: png } });
    expect(r.status).toBe(200);
    signInAs(null);
    expect((await call(publicSettings.GET)).data).toEqual({ agencyName: "Health Co", logoData: png });
  });
  it("rejects SVG (script risk), non-images and oversize logos", async () => {
    signInAs(w.admin);
    const svg = "data:image/svg+xml;base64," + Buffer.from("<svg onload='alert(1)'/>").toString("base64");
    expect((await call(settings.PUT, { method: "PUT", body: { logoData: svg } })).status).toBe(400);
    expect((await call(settings.PUT, { method: "PUT", body: { logoData: "javascript:alert(1)" } })).status).toBe(400);
    expect((await call(settings.PUT, { method: "PUT", body: { logoData: "data:image/png;base64," + "A".repeat(800_000) } })).status).toBe(400);
    expect((await call(settings.PUT, { method: "PUT", body: { agencyName: "" } })).status).toBe(400);
  });
  it("logo can be removed", async () => {
    signInAs(w.admin);
    await call(settings.PUT, { method: "PUT", body: { logoData: png } });
    await call(settings.PUT, { method: "PUT", body: { logoData: null } });
    expect((await call(publicSettings.GET)).data.logoData).toBeNull();
  });
});

describe("invites", () => {
  let w: Awaited<ReturnType<typeof seedWorld>>;
  beforeEach(async () => { w = await seedWorld(); signInAs(w.admin); });
  const invite = (body: object) => call(invites.POST, { method: "POST", body });
  const accept = (token: string, body: object) => call(acceptInvite.POST, { method: "POST", params: { token }, body });

  it("a partner created by invite gets the monthly default", async () => {
    const r = await invite({ email: "newpartner@test.local", name: "Nia", role: "PARTNER", partnerName: "Nia Referrals" });
    expect(r.status).toBe(201);
    const p = await prisma.partner.findFirstOrThrow({ where: { name: "Nia Referrals" } });
    expect(p).toMatchObject({ commissionTrigger: "RECURRING", recurringMonths: 12 });
  });

  it("admin invites a rep; the link creates their account once", async () => {
    const r = await invite({ email: "New.Rep@Test.local", name: "New Rep", role: "SALES_REP" });
    expect(r.status).toBe(201);
    expect(r.data.emailed).toBe(false);
    const token = tokenOf(r.data.link);
    signInAs(null);
    const info = await call(acceptInvite.GET, { params: { token } });
    expect(info.data).toMatchObject({ email: "new.rep@test.local", role: "SALES_REP" });
    expect((await accept(token, { name: "New Rep", password: PW })).status).toBe(201);
    const u = await prisma.user.findFirstOrThrow({ where: { email: "new.rep@test.local" } });
    expect(u.role).toBe("SALES_REP");
    expect(await realAuth.verifyLogin("new.rep@test.local", PW)).toMatchObject({ id: u.id });
    expect((await accept(token, { name: "Again", password: PW })).status).toBe(410);
    expect((await call(acceptInvite.GET, { params: { token } })).status).toBe(410);
  });

  it("only stores a hash of the link token", async () => {
    const r = await invite({ email: "h@test.local", role: "SALES_REP" });
    const row = await prisma.invite.findFirstOrThrow({ where: { email: "h@test.local" } });
    expect(row.tokenHash).not.toContain(tokenOf(r.data.link));
  });

  it("non-admins can't invite or see the team", async () => {
    signInAs(w.rep1);
    expect((await invite({ email: "x@test.local", role: "ADMIN" })).status).toBe(403);
    expect((await call(team.GET)).status).toBe(403);
    signInAs(w.p1User);
    expect((await invite({ email: "x@test.local", role: "PARTNER", partnerName: "X" })).status).toBe(403);
  });

  it("won't invite an email that already has an account", async () => {
    expect((await invite({ email: "REP1@test.local", role: "SALES_REP" })).status).toBe(409);
  });

  it("partner invite creates the partner company and links the login", async () => {
    const r = await invite({ email: "ref@test.local", name: "Rae", role: "PARTNER", partnerName: "Referral Co" });
    expect(r.status).toBe(201);
    await accept(tokenOf(r.data.link), { name: "Rae", password: PW });
    const p = await prisma.partner.findFirstOrThrow({ where: { name: "Referral Co" }, include: { user: true } });
    expect(p.user?.email).toBe("ref@test.local");
    expect(p.user?.role).toBe("PARTNER");
    signInAs(p.user!);
    expect((await call(deals.GET)).data).toEqual([]);
  });

  it("partner invite can't target a partner that already has a login, and needs a company", async () => {
    expect((await invite({ email: "z@test.local", role: "PARTNER", partnerId: w.partner1.id })).status).toBe(409);
    expect((await invite({ email: "z@test.local", role: "PARTNER" })).status).toBe(400);
  });

  it("cancelled, replaced and expired links stop working", async () => {
    const a = await invite({ email: "c@test.local", role: "SALES_REP" });
    const inv = await prisma.invite.findFirstOrThrow({ where: { email: "c@test.local", revokedAt: null } });
    const b = await call(inviteResend.POST, { method: "POST", params: { id: inv.id } });
    expect((await accept(tokenOf(a.data.link), { name: "C", password: PW })).status).toBe(410);
    await call(inviteById.DELETE, { method: "DELETE", params: { id: inv.id } });
    expect((await accept(tokenOf(b.data.link), { name: "C", password: PW })).status).toBe(410);

    const c = await invite({ email: "d@test.local", role: "SALES_REP" });
    await prisma.invite.updateMany({ where: { email: "d@test.local" }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await accept(tokenOf(c.data.link), { name: "D", password: PW })).status).toBe(410);
    expect(await prisma.user.count({ where: { email: { in: ["c@test.local", "d@test.local"] } } })).toBe(0);
  });

  it("re-inviting the same email cancels the older link", async () => {
    const a = await invite({ email: "e@test.local", role: "SALES_REP" });
    await invite({ email: "e@test.local", role: "ADMIN" });
    expect((await accept(tokenOf(a.data.link), { name: "E", password: PW })).status).toBe(410);
  });

  it("the same link used twice at once creates only one account", async () => {
    const r = await invite({ email: "race@test.local", role: "SALES_REP" });
    const t = tokenOf(r.data.link);
    const results = await Promise.all([1, 2, 3].map(() => accept(t, { name: "R", password: PW })));
    expect(results.filter((x) => x.status === 201)).toHaveLength(1);
    expect(await prisma.user.count({ where: { email: "race@test.local" } })).toBe(1);
  });

  it("sends the invite by email when email is configured", async () => {
    process.env.RESEND_API_KEY = "test"; process.env.EMAIL_FROM = "crm@test.local";
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const r = await invite({ email: "mail@test.local", role: "SALES_REP" });
    expect(r.data.emailed).toBe(true);
    const sent = JSON.parse((fetchSpy.mock.calls[0][1] as any).body);
    expect(sent.to).toEqual(["mail@test.local"]);
    expect(sent.text).toContain(r.data.link);
  });
});

describe("managing users", () => {
  let w: Awaited<ReturnType<typeof seedWorld>>;
  beforeEach(async () => { w = await seedWorld(); signInAs(w.admin); });
  const update = (id: string, body: object) => call(teamUser.PUT, { method: "PUT", params: { id }, body });

  it("admin can promote, demote and deactivate others", async () => {
    expect((await update(w.rep1.id, { role: "ADMIN" })).data.role).toBe("ADMIN");
    expect((await update(w.rep1.id, { role: "SALES_REP" })).data.role).toBe("SALES_REP");
    expect((await update(w.rep1.id, { active: false })).data.active).toBe(false);
  });
  it("admin can't lock themselves out or remove the last admin", async () => {
    expect((await update(w.admin.id, { active: false })).status).toBe(400);
    expect((await update(w.admin.id, { role: "SALES_REP" })).status).toBe(400);
    const second = await prisma.user.create({ data: { name: "A2", email: "a2@test.local", role: "ADMIN" } });
    expect((await update(second.id, { role: "SALES_REP" })).status).toBe(200);
  });
  it("partners can't be turned into staff, and roles can't be set to PARTNER", async () => {
    expect((await update(w.p1User.id, { role: "ADMIN" })).status).toBe(400);
    expect((await update(w.rep1.id, { role: "PARTNER" })).status).toBe(400);
  });
  it("non-admins can't manage users", async () => {
    signInAs(w.rep1);
    expect((await update(w.rep2.id, { active: false })).status).toBe(403);
    expect((await call(resetLink.POST, { method: "POST", params: { id: w.rep2.id } })).status).toBe(403);
  });
});

describe("password reset", () => {
  let w: Awaited<ReturnType<typeof seedWorld>>;
  beforeEach(async () => {
    w = await seedWorld();
    await prisma.user.update({ where: { id: w.rep1.id }, data: { password: await bcrypt.hash("old-password-1", 4) } });
  });
  const doReset = (token: string, password: string) => call(reset.POST, { method: "POST", body: { token, password } });

  it("admin reset link works exactly once and replaces the old password", async () => {
    signInAs(w.admin);
    const link = (await call(resetLink.POST, { method: "POST", params: { id: w.rep1.id } })).data.link;
    signInAs(null);
    expect((await doReset(tokenOf(link), "brand-new-pass-1")).status).toBe(200);
    expect(await realAuth.verifyLogin("rep1@test.local", "brand-new-pass-1")).not.toBeNull();
    expect(await realAuth.verifyLogin("rep1@test.local", "old-password-1")).toBeNull();
    expect((await doReset(tokenOf(link), "another-pass-12")).status).toBe(410);
  });
  it("expired links and garbage tokens are rejected", async () => {
    signInAs(w.admin);
    const link = (await call(resetLink.POST, { method: "POST", params: { id: w.rep1.id } })).data.link;
    await prisma.passwordResetToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await doReset(tokenOf(link), "brand-new-pass-1")).status).toBe(410);
    expect((await doReset("x".repeat(40), "brand-new-pass-1")).status).toBe(410);
  });
  it("forgot-password reveals nothing and sends nothing when email is off", async () => {
    const r = await call(forgot.POST, { method: "POST", body: { email: "rep1@test.local" } });
    expect(r.data).toEqual({ ok: true, emailEnabled: false });
    expect(await prisma.passwordResetToken.count()).toBe(0);
  });
  it("forgot-password emails a working link when email is on, and answers the same for unknown emails", async () => {
    process.env.RESEND_API_KEY = "test"; process.env.EMAIL_FROM = "crm@test.local";
    const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const unknown = await call(forgot.POST, { method: "POST", body: { email: "nobody@test.local" } });
    expect(fetchSpy).not.toHaveBeenCalled();
    const known = await call(forgot.POST, { method: "POST", body: { email: "rep1@test.local" } });
    expect(known.data).toEqual(unknown.data);
    const text = JSON.parse((fetchSpy.mock.calls[0][1] as any).body).text as string;
    const token = text.match(/reset-password\/([A-Za-z0-9_-]+)/)![1];
    expect((await doReset(token, "emailed-pass-12")).status).toBe(200);
  });
});

describe("my account", () => {
  let w: Awaited<ReturnType<typeof seedWorld>>;
  beforeEach(async () => {
    w = await seedWorld();
    await prisma.user.update({ where: { id: w.rep1.id }, data: { password: await bcrypt.hash("old-password-1", 4) } });
    signInAs(w.rep1);
  });
  it("needs the current password to change it", async () => {
    expect((await call(account.PUT, { method: "PUT", body: { newPassword: "new-password-12" } })).status).toBe(400);
    expect((await call(account.PUT, { method: "PUT", body: { currentPassword: "wrong", newPassword: "new-password-12" } })).status).toBe(400);
    expect((await call(account.PUT, { method: "PUT", body: { currentPassword: "old-password-1", newPassword: "new-password-12" } })).status).toBe(200);
    expect(await realAuth.verifyLogin("rep1@test.local", "new-password-12")).not.toBeNull();
  });
  it("can change name but not role or email", async () => {
    const r = await call(account.PUT, { method: "PUT", body: { name: "Rita", role: "ADMIN", email: "boss@test.local" } });
    expect(r.data).toMatchObject({ name: "Rita", role: "SALES_REP", email: "rep1@test.local" });
  });
});
