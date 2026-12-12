import { json, notFound, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { sendTest } from "@/lib/webhooks";

type Ctx = { params: { id: string } };

/** Sends a "ping" event now and reports what the receiver answered. */
export const POST = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const r = await sendTest(params.id);
  if (!r) throw notFound();
  return json(r);
});
