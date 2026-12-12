import { prisma } from "@/lib/db";
import { cleanCustomFields } from "@/lib/customFields";
import { getStages } from "@/lib/stages";
import { audit } from "@/lib/audit";
import { emit } from "@/lib/webhooks";
import { dealScope, HttpError, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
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
  if (user.role === "PARTNER") {
    // Same rule as the deal page: partners don't get the agency's internal notes or fields.
    return json(deals.map(({ notes, customFields, probability, ...d }) => d));
  }
  return json(deals);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, dealCreate);
  const stage = (await getStages()).find((s) => s.stage === body.stage)!;
  if (stage.hidden) throw new HttpError(400, `The ${stage.label} stage is turned off`);
  const customFields = await cleanCustomFields("DEAL", body.customFields);
  const deal = await prisma.deal.create({
    data: {
      name: body.name,
      value: body.value,
      stage: body.stage,
      probability: stage.probability,
      customFields: customFields as any,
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
  emit("deal.created", { id: deal.id, name: deal.name, value: deal.value, stage: deal.stage, clientId: deal.clientId, clientName: deal.client.name, salesRepId: deal.salesRepId, partnerId: deal.partnerId });
  await onDealStageChange(deal.id, null, deal.stage, user.id);
  await audit(user, "create", "Deal", deal.id, `Created deal ${deal.name} (${deal.client.name})`, { value: deal.value, stage: deal.stage, salesRep: deal.salesRep.name });
  return json(deal, 201);
});
