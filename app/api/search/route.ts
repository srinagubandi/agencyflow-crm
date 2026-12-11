import { prisma } from "@/lib/db";
import { dealScope, isStaff, json, requireUser, route } from "@/lib/api";

export const dynamic = "force-dynamic";

const LIMIT = 6;

/**
 * Searches across the records the signed-in user may see. Same rules as the
 * list endpoints: staff see all clients and contacts, reps only their own
 * deals, partners only their own deals, clients and leads; leads and partners
 * are admin-only for staff.
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const empty = { clients: [], contacts: [], deals: [], leads: [], partners: [] };
  if (q.length < 2) return json(empty);
  const has = { contains: q, mode: "insensitive" as const };
  const isPartner = user.role === "PARTNER";
  const admin = user.role === "ADMIN";

  const [clients, contacts, deals, leads, partners] = await Promise.all([
    prisma.client.findMany({
      where: { AND: [isPartner ? { deals: { some: { partner: { userId: user.id } } } } : {}, { OR: [{ name: has }, { website: has }, { phone: has }] }] },
      select: { id: true, name: true, website: true },
      take: LIMIT, orderBy: { name: "asc" },
    }),
    isStaff(user)
      ? prisma.contact.findMany({
          where: { OR: [{ name: has }, { email: has }, { phone: has }] },
          select: { id: true, name: true, email: true, client: { select: { id: true, name: true } } },
          take: LIMIT, orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    prisma.deal.findMany({
      where: { AND: [dealScope(user), { OR: [{ name: has }, { client: { name: has } }] }] },
      select: { id: true, name: true, stage: true, value: true, client: { select: { name: true } } },
      take: LIMIT, orderBy: { updatedAt: "desc" },
    }),
    admin || isPartner
      ? prisma.lead.findMany({
          where: { AND: [isPartner ? { partner: { userId: user.id } } : {}, { OR: [{ companyName: has }, { contactName: has }, { email: has }] }] },
          select: { id: true, companyName: true, status: true },
          take: LIMIT, orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    admin
      ? prisma.partner.findMany({ where: { OR: [{ name: has }, { email: has }] }, select: { id: true, name: true }, take: LIMIT, orderBy: { name: "asc" } })
      : Promise.resolve([]),
  ]);
  return json({ clients, contacts, deals, leads, partners });
});
