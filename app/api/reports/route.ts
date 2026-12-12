import { prisma } from "@/lib/db";
import { dealScope, HttpError, json, requireRole, requireUser, route } from "@/lib/api";

export const dynamic = "force-dynamic";

const OPEN = ["LEAD", "QUALIFIED", "PROPOSAL", "NEGOTIATION"] as const;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 1000) / 10);
const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

function parseRange(sp: URLSearchParams) {
  const now = new Date();
  const fromS = sp.get("from"), toS = sp.get("to");
  const from = fromS ? new Date(fromS + "T00:00:00.000Z") : new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const to = toS ? new Date(toS + "T23:59:59.999Z") : now;
  if (isNaN(from.getTime()) || isNaN(to.getTime())) throw new HttpError(400, "Dates must be YYYY-MM-DD");
  if (from > to) throw new HttpError(400, "'from' must be before 'to'");
  return { from, to };
}

/**
 * Sales reports for a date range (?from=&to=, default this year to date).
 * Won and lost counts use the day a deal was won or lost; pipeline and
 * forecast are open deals as of now. Reps only see their own deals; the rep
 * and partner breakdowns are admin-only.
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const admin = user.role === "ADMIN";
  const { from, to } = parseRange(req.nextUrl.searchParams);
  const inRange = (d: Date | null) => !!d && d >= from && d <= to;

  const deals = await prisma.deal.findMany({
    where: dealScope(user),
    select: {
      id: true, stage: true, value: true, probability: true, closeDate: true, createdAt: true, wonAt: true, lostAt: true,
      salesRepId: true, salesRep: { select: { name: true } }, partnerId: true,
    },
  });

  const won = deals.filter((d) => d.stage === "WON" && inRange(d.wonAt));
  const lost = deals.filter((d) => d.stage === "LOST" && inRange(d.lostAt));
  const open = deals.filter((d) => (OPEN as readonly string[]).includes(d.stage));
  const wonValue = won.reduce((a, d) => a + d.value, 0);
  const daysToWin = won.map((d) => (d.wonAt!.getTime() - d.createdAt.getTime()) / 86_400_000);

  const summary = {
    won: won.length,
    lost: lost.length,
    winRate: pct(won.length, won.length + lost.length),
    wonValue: r2(wonValue),
    avgDealSize: won.length ? r2(wonValue / won.length) : null,
    avgDaysToWin: daysToWin.length ? Math.round(daysToWin.reduce((a, b) => a + b, 0) / daysToWin.length) : null,
    openCount: open.length,
    openValue: r2(open.reduce((a, d) => a + d.value, 0)),
    weightedPipeline: r2(open.reduce((a, d) => a + (d.value * d.probability) / 100, 0)),
  };

  const pipelineByStage = OPEN.map((stage) => {
    const ds = open.filter((d) => d.stage === stage);
    return { stage, count: ds.length, value: r2(ds.reduce((a, d) => a + d.value, 0)), weighted: r2(ds.reduce((a, d) => a + (d.value * d.probability) / 100, 0)) };
  });

  // Forecast: open deals by expected close month for the next 6 months.
  const now = new Date();
  const thisMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const buckets = new Map<string, { label: string; count: number; value: number; weighted: number }>();
  buckets.set("overdue", { label: "Past due", count: 0, value: 0, weighted: 0 });
  for (let i = 0; i < 6; i++) {
    const k = monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1)));
    buckets.set(k, { label: k, count: 0, value: 0, weighted: 0 });
  }
  buckets.set("later", { label: "Later", count: 0, value: 0, weighted: 0 });
  buckets.set("none", { label: "No close date", count: 0, value: 0, weighted: 0 });
  for (const d of open) {
    let k: string;
    if (!d.closeDate) k = "none";
    else if (d.closeDate.getTime() < thisMonth) k = "overdue";
    else k = buckets.has(monthKey(d.closeDate)) ? monthKey(d.closeDate) : "later";
    const b = buckets.get(k)!;
    b.count++; b.value += d.value; b.weighted += (d.value * d.probability) / 100;
  }
  const forecast = Array.from(buckets.values()).map((b) => ({ ...b, value: r2(b.value), weighted: r2(b.weighted) }));

  let byRep: any[] | null = null;
  let byPartner: any[] | null = null;
  if (admin) {
    const reps = new Map<string, any>();
    for (const d of deals) {
      const r = reps.get(d.salesRepId) ?? { repId: d.salesRepId, name: d.salesRep.name ?? "Unknown", openCount: 0, openValue: 0, weighted: 0, won: 0, wonValue: 0, lost: 0 };
      if ((OPEN as readonly string[]).includes(d.stage)) { r.openCount++; r.openValue += d.value; r.weighted += (d.value * d.probability) / 100; }
      if (d.stage === "WON" && inRange(d.wonAt)) { r.won++; r.wonValue += d.value; }
      if (d.stage === "LOST" && inRange(d.lostAt)) r.lost++;
      reps.set(d.salesRepId, r);
    }
    byRep = Array.from(reps.values())
      .map((r) => ({ ...r, openValue: r2(r.openValue), weighted: r2(r.weighted), wonValue: r2(r.wonValue), winRate: pct(r.won, r.won + r.lost) }))
      .sort((a, b) => b.wonValue - a.wonValue || b.openValue - a.openValue);

    const [partners, leads, comms] = await Promise.all([
      prisma.partner.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.lead.findMany({ where: { createdAt: { gte: from, lte: to } }, select: { partnerId: true, status: true } }),
      prisma.commission.findMany({ where: { createdAt: { gte: from, lte: to } }, select: { partnerId: true, status: true, amount: true } }),
    ]);
    byPartner = partners.map((p) => {
      const ls = leads.filter((l) => l.partnerId === p.id);
      const ws = won.filter((d) => d.partnerId === p.id);
      const cs = comms.filter((c) => c.partnerId === p.id);
      const sum = (s: string) => r2(cs.filter((c) => c.status === s).reduce((a, c) => a + c.amount, 0));
      return {
        partnerId: p.id, name: p.name,
        leads: ls.length,
        accepted: ls.filter((l) => l.status === "ACCEPTED").length,
        declined: ls.filter((l) => l.status === "REJECTED").length,
        acceptRate: pct(ls.filter((l) => l.status === "ACCEPTED").length, ls.filter((l) => l.status !== "SUBMITTED").length),
        dealsWon: ws.length,
        wonValue: r2(ws.reduce((a, d) => a + d.value, 0)),
        commissionPending: sum("Pending"), commissionApproved: sum("Approved"), commissionPaid: sum("Paid"),
      };
    });
  }

  return json({ range: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }, summary, pipelineByStage, forecast, byRep, byPartner });
});
