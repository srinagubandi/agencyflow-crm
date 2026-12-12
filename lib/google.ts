/**
 * Gmail and Google Calendar sync for staff (admins and sales reps).
 *
 * Switched on by GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Each person connects
 * their own Google account; only emails and meetings with this CRM's client
 * contacts are logged, on the deals that person can see. Nothing else in their
 * mailbox or calendar is stored.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/api";
import { appUrl } from "@/lib/tokens";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];
const FIRST_SYNC_DAYS = 30;
const MAX_MESSAGES = 200; // per sync, newest first
const MAX_NOTE = 4000;

// Endpoints can be pointed at a local stand-in for testing; leave unset in production.
const AUTH_URL = () => process.env.GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = () => process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
const API_URL = () => (process.env.GOOGLE_API_URL || "https://www.googleapis.com").replace(/\/$/, "");
const REVOKE_URL = () => process.env.GOOGLE_REVOKE_URL || "https://oauth2.googleapis.com/revoke";

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const redirectUri = (origin?: string) => appUrl("/api/google/callback", origin);

// ── Refresh tokens are stored encrypted ─────────────────────────────────────
const key = () => createHash("sha256").update(`google-token:${process.env.NEXTAUTH_SECRET ?? ""}`).digest();
export function seal(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function unseal(sealed: string) {
  const [iv, tag, enc] = sealed.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

// ── OAuth ───────────────────────────────────────────────────────────────────
export function authUrl(state: string, origin?: string, loginHint?: string | null) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline", // we need a refresh token to sync later
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  if (loginHint) q.set("login_hint", loginHint);
  return `${AUTH_URL()}?${q}`;
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(TOKEN_URL(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(body.error_description || body.error || `Google sign-in failed (${res.status})`) as Error & { code?: string };
    e.code = body.error;
    throw e;
  }
  return body as { access_token: string; refresh_token?: string; scope?: string; id_token?: string; expires_in: number };
}

/** Exchanges the sign-in code and stores the (encrypted) refresh token for this user. */
export async function connect(userId: string, code: string, origin?: string) {
  const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri(origin) });
  if (!t.refresh_token) throw new HttpError(400, "Google didn't return offline access. Remove this app from your Google account's connections and try again.");
  const granted = (t.scope ?? "").split(" ");
  const missing = GOOGLE_SCOPES.filter((s) => s.startsWith("https://") && !granted.includes(s));
  if (missing.length) throw new HttpError(400, "Please allow both Gmail and Calendar access to connect.");
  const email = await googleEmail(t.access_token);
  return prisma.googleAccount.upsert({
    where: { userId },
    update: { email, refreshToken: seal(t.refresh_token), scope: t.scope ?? "", lastError: null, connectedAt: new Date() },
    create: { userId, email, refreshToken: seal(t.refresh_token), scope: t.scope ?? "" },
  });
}

async function googleEmail(accessToken: string) {
  const r = await api<{ emailAddress: string }>(accessToken, "/gmail/v1/users/me/profile");
  return r.emailAddress;
}

export async function disconnect(userId: string) {
  const acct = await prisma.googleAccount.findUnique({ where: { userId } });
  if (!acct) return;
  // Best effort: tell Google to drop the grant too.
  try { await fetch(`${REVOKE_URL()}?token=${encodeURIComponent(unseal(acct.refreshToken))}`, { method: "POST", signal: AbortSignal.timeout(10_000) }); } catch {}
  await prisma.googleAccount.delete({ where: { userId } });
}

async function accessTokenFor(acct: { id: string; refreshToken: string }) {
  try {
    return (await tokenRequest({ grant_type: "refresh_token", refresh_token: unseal(acct.refreshToken) })).access_token;
  } catch (e: any) {
    if (e?.code === "invalid_grant") {
      await prisma.googleAccount.update({ where: { id: acct.id }, data: { lastError: "Google access was removed or expired. Connect again." } });
      throw new HttpError(409, "Google access was removed or expired. Connect your Google account again.");
    }
    throw e;
  }
}

async function api<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(API_URL() + path, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(20_000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || `Google API error ${res.status}`);
  return body as T;
}

// ── Matching mail and meetings to deals ─────────────────────────────────────
const emailsIn = (s: string | undefined) => (s ?? "").toLowerCase().match(/[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}/g) ?? [];

/** Contact email -> the deal to log on: the client's newest open deal the user can see, else its newest deal. */
async function dealsByContact(user: { id: string; role: string }) {
  const contacts = await prisma.contact.findMany({ where: { email: { not: null } }, select: { email: true, clientId: true } });
  const deals = await prisma.deal.findMany({
    where: user.role === "ADMIN" ? {} : { salesRepId: user.id },
    select: { id: true, clientId: true, stage: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const byClient = new Map<string, string>();
  for (const d of deals) if (!byClient.has(d.clientId) && d.stage !== "WON" && d.stage !== "LOST") byClient.set(d.clientId, d.id);
  for (const d of deals) if (!byClient.has(d.clientId)) byClient.set(d.clientId, d.id);
  const map = new Map<string, string>();
  for (const c of contacts) {
    const deal = byClient.get(c.clientId);
    if (deal && c.email) map.set(c.email.trim().toLowerCase(), deal);
  }
  return map;
}

type GmailMessage = { id: string; internalDate: string; snippet?: string; payload?: { headers?: { name: string; value: string }[] } };
type CalEvent = { id: string; iCalUID?: string; status?: string; summary?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }; attendees?: { email: string }[]; htmlLink?: string };

async function logOnce(data: { dealId: string; userId: string; type: "EMAIL" | "MEETING"; notes: string; createdAt: Date; externalId: string }) {
  try {
    await prisma.activity.create({ data: { ...data, notes: data.notes.slice(0, MAX_NOTE) } });
    return 1;
  } catch (e: any) {
    if (e?.code === "P2002") return 0; // already logged (by this or another teammate's sync)
    throw e;
  }
}

/** Pulls recent Gmail messages and calendar meetings with client contacts into deal timelines. */
export async function syncUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { googleAccount: true } });
  if (!user?.googleAccount) throw new HttpError(400, "Connect your Google account first");
  if (!user.active || user.role === "PARTNER") throw new HttpError(403, "Google sync is for staff accounts");
  const acct = user.googleAccount;
  const since = acct.lastSyncAt ? new Date(acct.lastSyncAt.getTime() - 60 * 60 * 1000) : new Date(Date.now() - FIRST_SYNC_DAYS * 86_400_000);
  const started = new Date();
  try {
    const token = await accessTokenFor(acct);
    const contactDeal = await dealsByContact(user);
    let emails = 0, meetings = 0;
    if (contactDeal.size) {
      // Gmail: search in chunks of addresses so the query stays short.
      const addrs = Array.from(contactDeal.keys());
      const ids = new Set<string>();
      for (let i = 0; i < addrs.length && ids.size < MAX_MESSAGES; i += 25) {
        const who = addrs.slice(i, i + 25).map((a) => `"${a.replace(/"/g, "")}"`).join(" OR ");
        const q = `{from:(${who}) to:(${who}) cc:(${who})} after:${Math.floor(since.getTime() / 1000)}`;
        const list = await api<{ messages?: { id: string }[] }>(token, `/gmail/v1/users/me/messages?maxResults=${MAX_MESSAGES}&q=${encodeURIComponent(q)}`);
        for (const m of list.messages ?? []) ids.add(m.id);
      }
      for (const id of Array.from(ids).slice(0, MAX_MESSAGES)) {
        const m = await api<GmailMessage>(token, `/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Message-ID`);
        const h = (n: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value;
        const people = [...emailsIn(h("From")), ...emailsIn(h("To")), ...emailsIn(h("Cc"))];
        const dealId = people.map((p) => contactDeal.get(p)).find(Boolean);
        if (!dealId) continue;
        // The Message-ID is the same in everyone's mailbox, so one email is logged once per team.
        const externalId = `gmail:${(h("Message-ID") || `${acct.email}:${m.id}`).trim()}`;
        emails += await logOnce({
          dealId, userId, type: "EMAIL", createdAt: new Date(Number(m.internalDate)), externalId,
          notes: `From: ${h("From") ?? ""}\nTo: ${h("To") ?? ""}\nSubject: ${h("Subject") ?? "(no subject)"}\n\n${decodeEntities(m.snippet ?? "")}`,
        });
      }
      // Calendar: meetings that have started, with at least one client contact invited.
      const ev = await api<{ items?: CalEvent[] }>(token, `/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${encodeURIComponent(since.toISOString())}&timeMax=${encodeURIComponent(started.toISOString())}`);
      for (const e of ev.items ?? []) {
        if (e.status === "cancelled") continue;
        const guests = (e.attendees ?? []).map((a) => a.email.toLowerCase());
        const dealId = guests.map((g) => contactDeal.get(g)).find(Boolean);
        const start = e.start?.dateTime ?? e.start?.date;
        if (!dealId || !start) continue;
        meetings += await logOnce({
          dealId, userId, type: "MEETING", createdAt: new Date(start), externalId: `gcal:${e.iCalUID ?? e.id}:${start}`,
          notes: `Meeting: ${e.summary ?? "(no title)"}\nWith: ${guests.join(", ")}`,
        });
      }
    }
    await prisma.googleAccount.update({ where: { id: acct.id }, data: { lastSyncAt: started, lastError: null } });
    return { emails, meetings };
  } catch (e: any) {
    if (!(e instanceof HttpError)) await prisma.googleAccount.update({ where: { id: acct.id }, data: { lastError: String(e?.message ?? e).slice(0, 300) } });
    throw e;
  }
}

/** Creates a Google Calendar event (Google emails the invites) and logs it on the deal. */
export async function createMeeting(user: { id: string }, input: { dealId: string; title: string; start: Date; minutes: number; guests: string[]; details?: string }) {
  const acct = await prisma.googleAccount.findUnique({ where: { userId: user.id } });
  if (!acct) throw new HttpError(400, "Connect your Google account first");
  const token = await accessTokenFor(acct);
  const end = new Date(input.start.getTime() + input.minutes * 60_000);
  const e = await api<CalEvent>(token, `/calendar/v3/calendars/primary/events?sendUpdates=all`, {
    method: "POST",
    body: JSON.stringify({
      summary: input.title,
      description: input.details || undefined,
      start: { dateTime: input.start.toISOString() },
      end: { dateTime: end.toISOString() },
      attendees: input.guests.map((email) => ({ email })),
    }),
  });
  const start = e.start?.dateTime ?? input.start.toISOString();
  await logOnce({
    dealId: input.dealId, userId: user.id, type: "MEETING", createdAt: new Date(), externalId: `gcal:${e.iCalUID ?? e.id}:${start}`,
    notes: `Meeting scheduled: ${input.title}\nWhen: ${input.start.toUTCString()}\nWith: ${input.guests.join(", ") || "no guests"}`,
  });
  return { id: e.id, link: e.htmlLink };
}

const decodeEntities = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
