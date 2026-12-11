import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { commissionUpdate } from "@/lib/validation";
import { notify, partnerUserId } from "@/lib/notify";
import { formatCurrency } from "@/lib/utils";
import { audit, diff } from "@/lib/audit";
import { emit } from "@/lib/webhooks";
import { notFound } from "@/lib/api";

type Ctx = { params: { id: string } };

// Changing an amount or status (approve, mark paid) is an admin decision.
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, commissionUpdate);
  const before = await prisma.commission.findUnique({ where: { id: params.id }, include: { partner: { select: { name: true } } } });
  if (!before) throw notFound();
  const commission = await prisma.commission.update({ where: { id: params.id }, data: body });
  const changes = diff(before, commission, Object.keys(body));
  if (Object.keys(changes).length) emit("commission.updated", { id: commission.id, dealId: commission.dealId, partnerId: commission.partnerId, amount: commission.amount, status: commission.status, payoutDate: commission.payoutDate, changes });
  if (Object.keys(changes).length) await audit(user, "update", "Commission", commission.id, `Updated ${before.partner.name} commission (${formatCurrency(commission.amount)})`, changes);
  if (before && body.status && body.status !== before.status && body.status !== "Pending") {
    const uid = await partnerUserId(commission.partnerId);
    if (uid) {
      await notify([uid], {
        title: `Commission ${body.status.toLowerCase()}: ${formatCurrency(commission.amount)}`,
        link: "/dashboard/commissions",
        email: true,
      });
    }
  }
  return json(commission);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const gone = await prisma.commission.delete({ where: { id: params.id }, include: { partner: { select: { name: true } } } });
  await audit(user, "delete", "Commission", gone.id, `Deleted ${gone.status.toLowerCase()} ${gone.partner.name} commission of ${formatCurrency(gone.amount)}`);
  return json({ success: true });
});
