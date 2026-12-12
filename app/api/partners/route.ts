import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { partnerCreate } from "@/lib/validation";

export const GET = route(async () => {
  const user = await requireUser();
  // Partners only see their own record (not other partners' rates).
  const where = user.role === "PARTNER" ? { userId: user.id } : {};
  const partners = await prisma.partner.findMany({ where, orderBy: { name: "asc" } });
  return json(partners);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, partnerCreate);
  const partner = await prisma.partner.create({ data: body });
  return json(partner, 201);
});
