import { prisma } from "@/lib/db";
import { json, notFound, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { audit, diff } from "@/lib/audit";
import { partnerUpdate } from "@/lib/validation";
import { checkTriggerType } from "@/lib/commissions";
import { HttpError } from "@/lib/api";

type Ctx = { params: { id: string } };

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, partnerUpdate);
  const before = await prisma.partner.findUnique({ where: { id: params.id } });
  if (!before) throw notFound();
  if (!checkTriggerType({ ...before, ...body })) throw new HttpError(400, "A lead has no value when it's accepted, so \"lead accepted\" needs a fixed fee, not a percentage");
  const partner = await prisma.partner.update({ where: { id: params.id }, data: body });
  const changes = diff(before, partner, Object.keys(body));
  if (Object.keys(changes).length) await audit(user, "update", "Partner", partner.id, `Updated partner ${partner.name}`, changes);
  return json(partner);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const gone = await prisma.partner.delete({ where: { id: params.id } });
  await audit(user, "delete", "Partner", gone.id, `Deleted partner ${gone.name}`);
  return json({ success: true });
});
