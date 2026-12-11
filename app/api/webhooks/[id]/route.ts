import { prisma } from "@/lib/db";
import { HttpError, json, notFound, parseBody, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { webhookUpdate } from "@/lib/validation";
import { assertSafeUrl, checkEvents, newWebhookSecret } from "@/lib/webhooks";
import { audit, diff } from "@/lib/audit";

type Ctx = { params: { id: string } };

/** Edit URL or events, pause/resume (resuming clears the failure count), or rotate the secret. */
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const body = await parseBody(req, webhookUpdate);
  const before = await prisma.webhook.findUnique({ where: { id: params.id } });
  if (!before) throw notFound();
  const data: any = {};
  if (body.url !== undefined) {
    try { await assertSafeUrl(body.url); } catch (e: any) { throw new HttpError(400, e.message); }
    data.url = body.url;
  }
  if (body.events) data.events = checkEvents(body.events);
  if (body.active !== undefined) { data.active = body.active; if (body.active) data.failureCount = 0; }
  if (body.rotateSecret) data.secret = newWebhookSecret();
  const hook = await prisma.webhook.update({ where: { id: params.id }, data });
  const changes = diff(before, hook, ["url", "events", "active"]);
  if (body.rotateSecret) changes.secret = ["(old)", "(rotated)"] as any;
  if (Object.keys(changes).length) await audit(user, "update", "Webhook", hook.id, `Updated webhook to ${new URL(hook.url).host}`, changes);
  // The new secret is shown once, right after rotating.
  return json(body.rotateSecret ? hook : { ...hook, secret: hook.secret.slice(0, 10) + "…" });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const gone = await prisma.webhook.delete({ where: { id: params.id } });
  await audit(user, "delete", "Webhook", gone.id, `Deleted webhook to ${new URL(gone.url).host}`);
  return json({ success: true });
});
