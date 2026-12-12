import { prisma } from "@/lib/db";
import { HttpError, json, parseBody, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { webhookCreate } from "@/lib/validation";
import { assertSafeUrl, checkEvents, newWebhookSecret, WEBHOOK_EVENTS } from "@/lib/webhooks";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const masked = (s: string) => s.slice(0, 10) + "…";

export const GET = route(async () => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const hooks = await prisma.webhook.findMany({ include: { deliveries: { orderBy: { createdAt: "desc" }, take: 10 } }, orderBy: { createdAt: "asc" } });
  return json({ events: WEBHOOK_EVENTS, webhooks: hooks.map((h) => ({ ...h, secret: masked(h.secret) })) });
});

/** Adds a webhook. The signing secret is returned in full only here. */
export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const body = await parseBody(req, webhookCreate);
  const events = checkEvents(body.events);
  try { await assertSafeUrl(body.url); } catch (e: any) { throw new HttpError(400, e.message); }
  if ((await prisma.webhook.count()) >= 10) throw new HttpError(400, "At most 10 webhooks");
  const hook = await prisma.webhook.create({ data: { url: body.url, events, secret: newWebhookSecret(), createdById: user.id } });
  await audit(user, "create", "Webhook", hook.id, `Added webhook to ${new URL(hook.url).host} for ${events.join(", ")}`);
  return json(hook, 201);
});
