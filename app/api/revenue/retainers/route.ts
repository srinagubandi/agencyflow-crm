import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { retainerFill } from "@/lib/validation";
import { onRevenueSaved } from "@/lib/commissions";

export const dynamic = "force-dynamic";

/**
 * Fills one month's client revenue from won deals that carry a monthly
 * retainer. A client that already has revenue entered for that month is left
 * alone, so this is safe to run more than once and never overwrites real numbers.
 * Saved entries go through the same commission rules as hand-entered revenue.
 */
export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const { year, month } = await parseBody(req, retainerFill);
  const monthEnd = new Date(Date.UTC(year, month, 1)); // first instant of the next month

  const deals = await prisma.deal.findMany({
    where: { stage: "WON", monthlyValue: { gt: 0 }, wonAt: { lt: monthEnd } },
    select: { clientId: true, monthlyValue: true, client: { select: { name: true } } },
  });
  const perClient = new Map<string, { name: string; amount: number }>();
  for (const d of deals) {
    const cur = perClient.get(d.clientId) ?? { name: d.client.name, amount: 0 };
    cur.amount = Math.round((cur.amount + (d.monthlyValue ?? 0)) * 100) / 100;
    perClient.set(d.clientId, cur);
  }

  const created: { client: string; amount: number }[] = [];
  const skipped: { client: string; reason: string }[] = [];
  // Lock so two clicks at once can't both add the same month.
  const entries = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('revenue-retainers'))`;
    const made = [];
    for (const [clientId, { name, amount }] of Array.from(perClient)) {
      const existing = await tx.revenueEntry.findFirst({ where: { year, month, clientId } });
      if (existing) {
        skipped.push({ client: name, reason: "Revenue already entered for this month" });
        continue;
      }
      made.push(await tx.revenueEntry.create({ data: { year, month, clientId, amount, isRecurring: true } }));
      created.push({ client: name, amount });
    }
    return made;
  });
  for (const e of entries) await onRevenueSaved(e);
  if (created.length) await audit(user, "fill_retainers", "Revenue", null, `Filled ${year}-${String(month).padStart(2, "0")} revenue from retainers for ${created.length} client(s)`, { created });
  return json({ created, skipped });
});
