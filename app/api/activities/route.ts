import { prisma } from "@/lib/db";
import { findScopedDeal, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { activityCreate } from "@/lib/validation";

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, activityCreate);
  await findScopedDeal(user, body.dealId);
  const activity = await prisma.activity.create({
    data: { dealId: body.dealId, type: body.type, notes: body.notes, userId: user.id },
    include: { user: { select: { name: true } } },
  });
  return json(activity, 201);
});
