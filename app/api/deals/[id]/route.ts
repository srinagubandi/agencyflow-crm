import { prisma } from "@/lib/db";
import { STAGE_PROBABILITY } from "@/lib/utils";
import { dealScope, findScopedDeal, json, notFound, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { dealUpdate } from "@/lib/validation";
import { onDealStageChange, syncWonCommission } from "@/lib/commissions";

type Ctx = { params: { id: string } };

export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  const deal = await prisma.deal.findFirst({
    where: { id: params.id, ...dealScope(user) },
    include: {
      client: true,
      salesRep: { select: { id: true, name: true, email: true } },
      partner: true,
      activities: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      tasks: { include: { assignee: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!deal) throw notFound();
  if (user.role === "PARTNER") {
    // Partners see where their referral stands, not the agency's internal notes, activity or tasks.
    const { notes, activities, tasks, probability, salesRep, ...rest } = deal;
    return json({ ...rest, salesRep: { name: salesRep.name } });
  }
  return json(deal);
});

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const before = await findScopedDeal(user, params.id); // reps may only edit their own deals
  const body = await parseBody(req, dealUpdate);
  const { salesRepId, ...rest } = body;
  const data: any = { ...rest };
  if (body.stage) data.probability = STAGE_PROBABILITY[body.stage] ?? 10;
  // Only admins may reassign a deal to another rep; a rep's own id is ignored.
  if (user.role === "ADMIN" && salesRepId) data.salesRepId = salesRepId;
  const deal = await prisma.deal.update({ where: { id: params.id }, data });
  if (body.stage && body.stage !== before.stage) await onDealStageChange(deal.id, before.stage, body.stage, user.id);
  else if (deal.stage === "WON" && (deal.value !== before.value || deal.partnerId !== before.partnerId)) await syncWonCommission(deal.id);
  return json(deal);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  await findScopedDeal(user, params.id);
  await prisma.deal.delete({ where: { id: params.id } });
  return json({ success: true });
});
