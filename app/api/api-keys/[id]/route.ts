import { prisma } from "@/lib/db";
import { json, notFound, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { audit } from "@/lib/audit";

type Ctx = { params: { id: string } };

/** Revokes a key. It stops working immediately; the record stays for the audit trail. */
export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const res = await prisma.apiKey.updateMany({ where: { id: params.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (res.count === 0) throw notFound();
  const key = await prisma.apiKey.findUnique({ where: { id: params.id } });
  await audit(user, "revoke", "ApiKey", params.id, `Revoked API key "${key?.name}" (crm_${key?.prefix}_…)`);
  return json({ success: true });
});
