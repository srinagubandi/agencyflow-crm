import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { contactCreate } from "@/lib/validation";

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, contactCreate);
  const contact = await prisma.contact.create({ data: body });
  return json(contact, 201);
});
