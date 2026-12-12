import { prisma } from "@/lib/db";
import { cleanCustomFields } from "@/lib/customFields";
import { getStages } from "@/lib/stages";
import { audit, diff } from "@/lib/audit";
import { dealScope, findScopedDeal, HttpError, json, notFound, parseBody, requireRole, requireUser, route } from "@/lib/api";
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
    const { notes, activities, tasks, probability, salesRep, customFields, ...rest } = deal;
    return json({ ...rest, salesRep: { name: salesRep.name } });
  }
  return json(deal);
});

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const before = await findScopedDeal(user, params.id); // reps may only edit their own deals
  const body = await parseBody(req, dealUpdate);
  const { salesRepId, customFields: rawFields, ...rest } = body;
  const data: any = { ...rest };
  if (body.stage && body.stage !== before.stage) {
    const stage = (await getStages()).find((s) => s.stage === body.stage)!;
    if (stage.hidden) throw new HttpError(400, `The ${stage.label} stage is turned off`);
    data.probability = stage.probability;
  }
  const customFields = await cleanCustomFields("DEAL", rawFields, before.customFields);
  if (customFields !== undefined) data.customFields = customFields;
  // Only admins may reassign a deal to another rep; a rep's own id is ignored.
  if (user.role === "ADMIN" && salesRepId) data.salesRepId = salesRepId;
  const stageChanged = !!body.stage && body.stage !== before.stage;
  if (stageChanged) {
    // Only apply the move if nobody else moved the deal since we read it, so commission
    // side effects always match the stage that is actually stored.
    const { count } = await prisma.deal.updateMany({ where: { id: params.id, stage: before.stage }, data });
    if (count === 0) throw new HttpError(409, "This deal was just changed by someone else. Refresh and try again.");
  }
  const deal = stageChanged ? await prisma.deal.findUniqueOrThrow({ where: { id: params.id } }) : await prisma.deal.update({ where: { id: params.id }, data });
  if (stageChanged) await onDealStageChange(deal.id, before.stage, body.stage!, user.id);
  else if (deal.stage === "WON" && (deal.value !== before.value || deal.partnerId !== before.partnerId)) await syncWonCommission(deal.id);
  const changes = diff(before, deal, Object.keys(data));
  delete changes.probability; // follows the stage
  if (Object.keys(changes).length) await audit(user, "update", "Deal", deal.id, `Updated deal ${deal.name}`, changes);
  return json(deal);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const d = await findScopedDeal(user, params.id);
  // Money and signed records are kept: a deal with approved/paid commissions or an accepted proposal can't be deleted.
  const [settled, accepted] = await Promise.all([
    prisma.commission.count({ where: { dealId: d.id, status: { not: "Pending" } } }),
    prisma.proposal.count({ where: { dealId: d.id, status: "ACCEPTED" } }),
  ]);
  if (settled || accepted) {
    throw new HttpError(409, `This deal has ${settled ? "approved or paid commissions" : "an accepted proposal"}, so it is kept as a record. Mark it Lost instead.`);
  }
  await prisma.deal.delete({ where: { id: params.id } });
  await audit(user, "delete", "Deal", d.id, `Deleted deal ${d.name}`, { value: d.value, stage: d.stage });
  return json({ success: true });
});
