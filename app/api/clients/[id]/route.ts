import { prisma } from "@/lib/db";
import { dealScope, json, notFound, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { clientUpdate } from "@/lib/validation";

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
  return json(client);
});

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, clientUpdate);
  const client = await prisma.client.update({ where: { id: params.id }, data: body });
  return json(client);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  await prisma.client.delete({ where: { id: params.id } });
  return json({ success: true });
});
