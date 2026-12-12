import { prisma } from "@/lib/db";
import { STAGE_PROBABILITY } from "@/lib/utils";
import { dealScope, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { dealCreate } from "@/lib/validation";
import { onDealStageChange } from "@/lib/commissions";

export const GET = route(async () => {
  const user = await requireUser();
  const deals = await prisma.deal.findMany({
    where: dealScope(user),
    include: {
      client: { select: { id: true, name: true } },
      salesRep: { select: { id: true, name: true } },
      partner: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return json(deals);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, dealCreate);
  const deal = await prisma.deal.create({
    data: {
      name: body.name,
      value: body.value,
      stage: body.stage,
      probability: STAGE_PROBABILITY[body.stage] ?? 10,
      closeDate: body.closeDate ?? null,
      notes: body.notes ?? null,
      clientId: body.clientId,
      // Only admins may create a deal on someone else's behalf.
      salesRepId: user.role === "ADMIN" && body.salesRepId ? body.salesRepId : user.id,
      partnerId: body.partnerId ?? null,
      monthlyValue: body.monthlyValue ?? null,
    },
    include: { client: { select: { id: true, name: true } }, salesRep: { select: { id: true, name: true } } },
  });
  await onDealStageChange(deal.id, null, deal.stage, user.id);
  return json(deal, 201);
});
