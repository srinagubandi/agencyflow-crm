import { createHmac, randomBytes, randomUUID } from "crypto";
import { lookup } from "dns/promises";
import { lookup as dnsLookup, LookupAddress } from "dns";
import { isIP } from "net";
import http from "http";
import https from "https";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/api";

export const WEBHOOK_EVENTS = [
  "client.created",
  "deal.created",
  "deal.stage_changed",
  "deal.won",
  "deal.lost",
  "lead.submitted",
  "lead.accepted",
  "lead.declined",
  "commission.created",
  "commission.updated",
  "proposal.sent",
  "proposal.accepted",
  "proposal.declined",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number] | "ping";

const TIMEOUT_MS = 5000;
const KEEP_DELIVERIES = 20;
const DISABLE_AFTER = 20; // consecutive failures

/** Validates and de-duplicates a list of event names; throws a 400 on an unknown one. */
export function checkEvents(events: string[]) {
  const bad = events.filter((e) => !(WEBHOOK_EVENTS as readonly string[]).includes(e));
  if (bad.length) throw new HttpError(400, `Unknown event: ${bad.join(", ")}`);
  return Array.from(new Set(events));
}

export const newWebhookSecret = () => "whsec_" + randomBytes(24).toString("base64url");

/** HMAC-SHA256 over "<timestamp>.<body>", hex. Receivers recompute it with their copy of the secret. */
export const sign = (secret: string, timestamp: string, body: string) => createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

function privateAddress(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    const mapped = v.match(/^::ffff:(?:0:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/); // ::ffff:7f00:1 = 127.0.0.1
    if (mapped) { const h = parseInt(mapped[1], 16), l = parseInt(mapped[2], 16); return privateAddress(`${h >> 8}.${h & 255}.${l >> 8}.${l & 255}`); }
    if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
    if (v.startsWith("64:ff9b:") || v.startsWith("2002:")) return true; // NAT64 / 6to4 can wrap private IPv4
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/**
 * Throws unless the URL is an https URL (http allowed only with
 * WEBHOOK_ALLOW_HTTP=true) whose host resolves only to public addresses
 * (private ones allowed only with WEBHOOK_ALLOW_PRIVATE=true, for testing).
 * Stops a webhook from being pointed at the server's own network.
 */
export async function assertSafeUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Not a valid URL"); }
  const httpOk = process.env.WEBHOOK_ALLOW_HTTP === "true";
  if (url.protocol !== "https:" && !(httpOk && url.protocol === "http:")) throw new Error("Webhook URLs must use https");
  if (url.username || url.password) throw new Error("Webhook URLs can't contain a username or password");
  if (process.env.WEBHOOK_ALLOW_PRIVATE === "true") return url;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) throw new Error("Webhook URLs must be public addresses");
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => { throw new Error(`Can't resolve ${host}`); })).map((a) => a.address);
  if (addrs.length === 0 || addrs.some(privateAddress)) throw new Error("Webhook URLs must be public addresses");
  return url;
}

/**
 * DNS lookup used for the actual connection: refuses private addresses, so a host
 * that answered with a public address during the check can't switch to an internal
 * one when we connect (DNS rebinding).
 */
export function safeLookup(hostname: string, options: any, cb: (err: Error | null, address: any, family?: number) => void) {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses: LookupAddress[]) => {
    if (err) return cb(err, undefined as any);
    const allowPrivate = process.env.WEBHOOK_ALLOW_PRIVATE === "true";
    if (!allowPrivate && (addresses.length === 0 || addresses.some((a) => privateAddress(a.address)))) return cb(new Error("Webhook URLs must be public addresses"), undefined as any);
    if (options?.all) return cb(null, addresses);
    cb(null, addresses[0].address, addresses[0].family);
  });
}

/** POSTs without following redirects, with the safe lookup and a hard timeout. */
function postSafely(url: URL, body: string, headers: Record<string, string>): Promise<{ status: number }> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(url, { method: "POST", headers: { ...headers, "Content-Length": Buffer.byteLength(body).toString() }, lookup: safeLookup as any, timeout: TIMEOUT_MS }, (res) => {
      res.resume(); // we only need the status
      resolve({ status: res.statusCode ?? 0 });
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error(`Timed out after ${TIMEOUT_MS / 1000}s`), { name: "TimeoutError" })));
    req.on("error", reject);
    req.end(body);
  });
}

async function deliver(hook: { id: string; url: string; secret: string; failureCount: number }, event: WebhookEvent, data: unknown) {
  const body = JSON.stringify({ id: randomUUID(), event, createdAt: new Date().toISOString(), data });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const started = Date.now();
  let status: number | null = null;
  let error: string | null = null;
  try {
    const url = await assertSafeUrl(hook.url); // re-checked on every send: DNS can change after the hook was saved
    const res = await postSafely(url, body, {
        "Content-Type": "application/json",
        "User-Agent": "CRM-Webhooks/1.0",
        "X-CRM-Event": event,
        "X-CRM-Timestamp": timestamp,
        "X-CRM-Signature": `sha256=${sign(hook.secret, timestamp, body)}`,
    });
    status = res.status;
    if (status < 200 || status >= 300) error = `HTTP ${status}`;
  } catch (e: any) {
    error = e?.name === "TimeoutError" ? `Timed out after ${TIMEOUT_MS / 1000}s` : String(e?.message ?? e).slice(0, 300);
  }
  const ok = !error;
  const failures = ok ? 0 : hook.failureCount + 1;
  await prisma.$transaction([
    prisma.webhookDelivery.create({ data: { webhookId: hook.id, event, status, error, durationMs: Date.now() - started } }),
    prisma.webhook.update({
      where: { id: hook.id },
      data: { lastStatus: status, lastError: error, lastDeliveredAt: new Date(), failureCount: failures, ...(failures >= DISABLE_AFTER ? { active: false } : {}) },
    }),
  ]);
  // Keep only the most recent deliveries per hook.
  const old = await prisma.webhookDelivery.findMany({ where: { webhookId: hook.id }, orderBy: { createdAt: "desc" }, skip: KEEP_DELIVERIES, select: { id: true } });
  if (old.length) await prisma.webhookDelivery.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return { ok, status, error };
}

const pending = new Set<Promise<unknown>>();

/**
 * Sends `event` to every active webhook subscribed to it. Runs in the
 * background so a slow receiver never slows the request that caused it.
 */
export function emit(event: WebhookEvent, data: unknown) {
  const p = (async () => {
    const hooks = await prisma.webhook.findMany({ where: { active: true, events: { has: event } } });
    await Promise.all(hooks.map((h) => deliver(h, event, data)));
  })().catch((e) => console.error("webhook emit failed", e));
  pending.add(p);
  p.finally(() => pending.delete(p));
}

/** Waits for background deliveries (tests, and the "send test" button). */
export async function flushWebhooks() {
  while (pending.size) await Promise.all(Array.from(pending));
}

export async function sendTest(hookId: string) {
  const hook = await prisma.webhook.findUnique({ where: { id: hookId } });
  if (!hook) return null;
  return deliver(hook, "ping", { message: "Test delivery from your CRM" });
}
