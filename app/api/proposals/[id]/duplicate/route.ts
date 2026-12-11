import { prisma } from "@/lib/db";
import { dealScope, json, notFound, requireRole, requireUser, route } from "@/lib/api";
import { audit } from "@/lib/audit";

type Ctx = { params: { id: string } };

/** Copies any proposal into a new draft (to revise one that was answered). */
export const POST = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const p = await prisma.proposal.findFirst({ where: { id: params.id, deal: dealScope(user) } });
  if (!p) throw notFound();
  const copy = await prisma.proposal.create({
    data: {
      dealId: p.dealId, title: p.title, intro: p.intro, terms: p.terms, items: p.items as any, discount: p.discount,
      oneTimeTotal: p.oneTimeTotal, monthlyTotal: p.monthlyTotal, validUntil: null, createdById: user.id,
    },
  });
  await audit(user, "create", "Proposal", copy.id, `Copied proposal #${p.number} into draft #${copy.number}`);
  return json(copy, 201);
});
