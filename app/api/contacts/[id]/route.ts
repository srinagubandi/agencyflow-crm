import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { contactUpdate } from "@/lib/validation";

type Ctx = { params: { id: string } };

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, contactUpdate);
  const contact = await prisma.contact.update({ where: { id: params.id }, data: body });
  return json(contact);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  await prisma.contact.delete({ where: { id: params.id } });
  return json({ success: true });
});
