import { createHmac, randomBytes, randomUUID } from "crypto";
import { lookup } from "dns/promises";
import { isIP } from "net";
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
    if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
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

async function deliver(hook: { id: string; url: string; secret: string; failureCount: number }, event: WebhookEvent, data: unknown) {
  const body = JSON.stringify({ id: randomUUID(), event, createdAt: new Date().toISOString(), data });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const started = Date.now();
  let status: number | null = null;
  let error: string | null = null;
  try {
    await assertSafeUrl(hook.url); // re-checked on every send: DNS can change after the hook was saved
    const res = await fetch(hook.url, {
      method: "POST",
      redirect: "manual", // a redirect could point somewhere we wouldn't send to
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "CRM-Webhooks/1.0",
        "X-CRM-Event": event,
        "X-CRM-Timestamp": timestamp,
        "X-CRM-Signature": `sha256=${sign(hook.secret, timestamp, body)}`,
      },
      body,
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
