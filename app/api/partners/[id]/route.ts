import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { partnerUpdate } from "@/lib/validation";

type Ctx = { params: { id: string } };

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, partnerUpdate);
  const partner = await prisma.partner.update({ where: { id: params.id }, data: body });
  return json(partner);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  await prisma.partner.delete({ where: { id: params.id } });
  return json({ success: true });
});
