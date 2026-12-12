import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { clientCreate } from "@/lib/validation";
import { cleanCustomFields } from "@/lib/customFields";
import { audit } from "@/lib/audit";
import { emit } from "@/lib/webhooks";

export const GET = route(async () => {
  const user = await requireUser();
  // Partners only see clients they are attached to through a deal.
  const where = user.role === "PARTNER" ? { deals: { some: { partner: { userId: user.id } } } } : {};
  const clients = await prisma.client.findMany({
    where,
    include: { contacts: true, _count: { select: { deals: true } } },
    orderBy: { name: "asc" },
  });
  // Partners don't get the agency's own custom fields on clients.
  if (user.role === "PARTNER") return json(clients.map(({ customFields, ...c }) => c));
  return json(clients);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, clientCreate);
  const customFields = await cleanCustomFields("CLIENT", body.customFields);
  const client = await prisma.client.create({ data: { ...body, customFields: customFields as any } });
  await audit(user, "create", "Client", client.id, `Created client ${client.name}`);
  emit("client.created", { id: client.id, name: client.name, website: client.website, phone: client.phone, customFields: client.customFields });
  return json(client, 201);
});
