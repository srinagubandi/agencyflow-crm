import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { partnerCreate } from "@/lib/validation";
import { audit } from "@/lib/audit";
import { checkTriggerType, withCommissionDefaults } from "@/lib/commissions";
import { HttpError } from "@/lib/api";

export const GET = route(async () => {
  const user = await requireUser();
  // Partners only see their own record (not other partners' rates).
  const where = user.role === "PARTNER" ? { userId: user.id } : {};
  // Reps need partner names for deals and leads, not each partner's commission deal.
  const select = user.role === "SALES_REP" ? { id: true, name: true, email: true, phone: true, userId: true } : undefined;
  const partners = await prisma.partner.findMany({ where, select, orderBy: { name: "asc" } });
  return json(partners);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, partnerCreate);
  const data = withCommissionDefaults(body);
  if (!checkTriggerType({ commissionType: data.commissionType ?? "PERCENTAGE", ...data })) throw new HttpError(400, "A lead has no value when it's accepted, so \"lead accepted\" needs a fixed fee, not a percentage");
  const partner = await prisma.partner.create({ data });
  await audit(user, "create", "Partner", partner.id, `Added partner ${partner.name}`, { commissionType: partner.commissionType, commissionRate: partner.commissionRate, commissionTrigger: partner.commissionTrigger });
  return json(partner, 201);
});
