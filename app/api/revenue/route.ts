import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { revenueUpsert } from "@/lib/validation";
import { onRevenueSaved } from "@/lib/commissions";

export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const yearParam = parseInt(req.nextUrl.searchParams.get("year") ?? "", 10);
  const year = Number.isFinite(yearParam) ? yearParam : new Date().getFullYear();
  const entries = await prisma.revenueEntry.findMany({
    where: { year },
    include: { client: { select: { id: true, name: true } } },
    orderBy: { month: "asc" },
  });
  return json(entries);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, revenueUpsert);
  const clientId = body.clientId ?? null;
  // Same lock as the retainer fill, so one client-month never gets two rows.
  const entry = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('revenue-retainers'))`;
    const existing = await tx.revenueEntry.findFirst({ where: { year: body.year, month: body.month, clientId } });
    return existing
      ? tx.revenueEntry.update({ where: { id: existing.id }, data: { amount: body.amount } })
      : tx.revenueEntry.create({
          data: { year: body.year, month: body.month, amount: body.amount, clientId, isRecurring: body.isRecurring ?? !!clientId },
        });
  });
  await onRevenueSaved(entry);
  return json(entry);
});
