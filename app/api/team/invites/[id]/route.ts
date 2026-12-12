import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { json, notFound, requireRole, requireUser, route, requireBrowserSession } from "@/lib/api";

type Ctx = { params: { id: string } };

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user); // an API key can't add, change or reset people
  const res = await prisma.invite.updateMany({ where: { id: params.id, acceptedAt: null }, data: { revokedAt: new Date() } });
  if (res.count === 0) throw notFound();
  const inv = await prisma.invite.findUnique({ where: { id: params.id }, select: { email: true } });
  await audit(user, "revoke", "Invite", params.id, `Revoked invite for ${inv?.email ?? "unknown"}`);
  return json({ success: true });
});
