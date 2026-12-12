import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { contactCreate } from "@/lib/validation";
import { cleanCustomFields } from "@/lib/customFields";
import { audit } from "@/lib/audit";

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, contactCreate);
  const customFields = await cleanCustomFields("CONTACT", body.customFields);
  const contact = await prisma.contact.create({ data: { ...body, customFields: customFields as any } });
  await audit(user, "create", "Contact", contact.id, `Added contact ${contact.name}`);
  return json(contact, 201);
});
