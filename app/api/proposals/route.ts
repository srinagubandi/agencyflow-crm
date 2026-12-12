import { prisma } from "@/lib/db";
import { dealScope, findScopedDeal, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { proposalCreate } from "@/lib/validation";
import { totals } from "@/lib/proposals";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** Proposals on deals the user can see (?dealId= for one deal). Staff only. */
export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const dealId = req.nextUrl.searchParams.get("dealId");
  const list = await prisma.proposal.findMany({
    where: { deal: dealScope(user), ...(dealId ? { dealId } : {}) },
    select: {
      id: true, number: true, title: true, status: true, oneTimeTotal: true, monthlyTotal: true, validUntil: true,
      sentAt: true, viewedAt: true, respondedAt: true, responderName: true, createdAt: true, updatedAt: true,
      deal: { select: { id: true, name: true, client: { select: { name: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
  return json(list);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, proposalCreate);
  const deal = await findScopedDeal(user, body.dealId);
  const t = totals(body.items, body.discount);
  const p = await prisma.proposal.create({
    data: {
      dealId: deal.id, title: body.title, intro: body.intro ?? null, terms: body.terms ?? null, items: body.items, discount: body.discount,
      validUntil: body.validUntil ?? null, oneTimeTotal: t.oneTimeTotal, monthlyTotal: t.monthlyTotal, createdById: user.id,
    },
  });
  await audit(user, "create", "Proposal", p.id, `Started proposal #${p.number} "${p.title}" for ${deal.name}`);
  return json(p, 201);
});
