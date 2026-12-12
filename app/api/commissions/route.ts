import { prisma } from "@/lib/db";
import { dealScope, findScopedDeal, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { commissionCreate } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { emit } from "@/lib/webhooks";

export const GET = route(async () => {
  const user = await requireUser();
  // Admins see all; reps see commissions on their deals; partners see their own.
  const where =
    user.role === "ADMIN" ? {} :
    user.role === "PARTNER" ? { partner: { userId: user.id } } :
    { deal: dealScope(user) };
  const commissions = await prisma.commission.findMany({
    where,
    include: {
      deal: { select: { id: true, name: true, client: { select: { name: true } } } },
      partner: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return json(commissions);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, commissionCreate);
  await findScopedDeal(user, body.dealId);
  const commission = await prisma.commission.create({
    data: {
      dealId: body.dealId,
      partnerId: body.partnerId,
      amount: body.amount,
      // Only admins can approve or mark paid.
      status: user.role === "ADMIN" ? body.status : "Pending",
      payoutDate: user.role === "ADMIN" ? body.payoutDate ?? null : null,
      notes: body.notes ?? null,
    },
    include: { deal: { select: { name: true } }, partner: { select: { name: true } } },
  });
  await audit(user, "create", "Commission", commission.id, `Added ${commission.status.toLowerCase()} commission of ${commission.amount} for ${commission.partner.name} on ${commission.deal.name}`);
  emit("commission.created", { id: commission.id, dealId: commission.dealId, partnerId: commission.partnerId, amount: commission.amount, status: commission.status, notes: commission.notes, automatic: false });
  return json(commission, 201);
});
