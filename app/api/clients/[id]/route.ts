import { prisma } from "@/lib/db";
import { dealScope, HttpError, json, notFound, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { clientUpdate } from "@/lib/validation";
import { cleanCustomFields } from "@/lib/customFields";
import { audit, diff } from "@/lib/audit";

type Ctx = { params: { id: string } };

export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const where = user.role === "PARTNER"
    ? { id: params.id, deals: { some: { partner: { userId: user.id } } } }
    : { id: params.id };
  const client = await prisma.client.findFirst({
    where,
    include: {
      contacts: true,
      // Each role only sees the deals it is allowed to see.
      deals: { where: dealScope(user), include: { salesRep: { select: { name: true } } } },
    },
  });
  if (!client) throw notFound();
  if (user.role === "PARTNER") {
    // Same rule as the deal routes: no internal notes, fields or probability for partners.
    return json({ ...client, customFields: undefined, deals: client.deals.map(({ notes, customFields, probability, ...d }) => d) });
  }
  return json(client);
});

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, clientUpdate);
  const before = await prisma.client.findUnique({ where: { id: params.id } });
  if (!before) throw notFound();
  const customFields = await cleanCustomFields("CLIENT", body.customFields, before.customFields);
  const client = await prisma.client.update({ where: { id: params.id }, data: { ...body, customFields: customFields as any } });
  const changes = diff(before, client, Object.keys(body));
  if (Object.keys(changes).length) await audit(user, "update", "Client", client.id, `Updated client ${client.name}`, changes);
  return json(client);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const [settled, accepted] = await Promise.all([
    prisma.commission.count({ where: { deal: { clientId: params.id }, status: { not: "Pending" } } }),
    prisma.proposal.count({ where: { deal: { clientId: params.id }, status: "ACCEPTED" } }),
  ]);
  if (settled || accepted) throw new HttpError(409, `This client has ${settled ? "approved or paid commissions" : "an accepted proposal"}, so it is kept as a record.`);
  const gone = await prisma.client.delete({ where: { id: params.id } });
  await audit(user, "delete", "Client", gone.id, `Deleted client ${gone.name} and its contacts and deals`);
  return json({ success: true });
});
