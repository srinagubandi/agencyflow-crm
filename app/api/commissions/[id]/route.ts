import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { commissionUpdate } from "@/lib/validation";
import { notify, partnerUserId } from "@/lib/notify";
import { formatCurrency } from "@/lib/utils";

type Ctx = { params: { id: string } };

// Changing an amount or status (approve, mark paid) is an admin decision.
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, commissionUpdate);
  const before = await prisma.commission.findUnique({ where: { id: params.id } });
  const commission = await prisma.commission.update({ where: { id: params.id }, data: body });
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
  await prisma.commission.delete({ where: { id: params.id } });
  return json({ success: true });
});
