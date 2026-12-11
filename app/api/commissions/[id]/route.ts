import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { commissionUpdate } from "@/lib/validation";

type Ctx = { params: { id: string } };

// Changing an amount or status (approve, mark paid) is an admin decision.
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, commissionUpdate);
  const commission = await prisma.commission.update({ where: { id: params.id }, data: body });
  return json(commission);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  await prisma.commission.delete({ where: { id: params.id } });
  return json({ success: true });
});
