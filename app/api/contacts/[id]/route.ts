import { prisma } from "@/lib/db";
import { json, notFound, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { cleanCustomFields } from "@/lib/customFields";
import { audit, diff } from "@/lib/audit";
import { contactUpdate } from "@/lib/validation";

type Ctx = { params: { id: string } };

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, contactUpdate);
  const before = await prisma.contact.findUnique({ where: { id: params.id } });
  if (!before) throw notFound();
  const customFields = await cleanCustomFields("CONTACT", body.customFields, before.customFields);
  const contact = await prisma.contact.update({ where: { id: params.id }, data: { ...body, customFields: customFields as any } });
  const changes = diff(before, contact, Object.keys(body));
  if (Object.keys(changes).length) await audit(user, "update", "Contact", contact.id, `Updated contact ${contact.name}`, changes);
  return json(contact);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const gone = await prisma.contact.delete({ where: { id: params.id } });
  await audit(user, "delete", "Contact", gone.id, `Removed contact ${gone.name}`);
  return json({ success: true });
});
