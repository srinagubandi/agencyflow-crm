import { prisma } from "@/lib/db";
import { json, notFound, requireRole, requireUser, route } from "@/lib/api";

type Ctx = { params: { id: string } };

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const res = await prisma.invite.updateMany({ where: { id: params.id, acceptedAt: null }, data: { revokedAt: new Date() } });
  if (res.count === 0) throw notFound();
  return json({ success: true });
});
