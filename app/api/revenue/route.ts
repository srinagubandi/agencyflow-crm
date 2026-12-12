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
  const existing = await prisma.revenueEntry.findFirst({ where: { year: body.year, month: body.month, clientId } });
  const entry = existing
    ? await prisma.revenueEntry.update({ where: { id: existing.id }, data: { amount: body.amount } })
    : await prisma.revenueEntry.create({
        data: { year: body.year, month: body.month, amount: body.amount, clientId, isRecurring: body.isRecurring ?? !!clientId },
      });
  await onRevenueSaved(entry);
  return json(entry);
});
