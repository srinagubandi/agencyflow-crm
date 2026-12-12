import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { dealScope, requireUser, route } from "@/lib/api";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  const where = dealScope(user);

  const deals = await prisma.deal.findMany({
    where,
    include: { salesRep: { select: { id: true, name: true } } },
  });

  const wonDeals = deals.filter((d: any) => d.stage === "WON");
  const totalRevenue = wonDeals.reduce((s: number, d: any) => s + d.value, 0);
  const weightedPipeline = deals
    .filter((d: any) => d.stage !== "WON" && d.stage !== "LOST")
    .reduce((s: number, d: any) => s + d.value * (d.probability / 100), 0);

  const pipeline = ["LEAD","QUALIFIED","PROPOSAL","NEGOTIATION","WON","LOST"].map((stage: string) => ({
    stage,
    count: deals.filter((d: any) => d.stage === stage).length,
    value: deals.filter((d: any) => d.stage === stage).reduce((s: number, d: any) => s + d.value, 0),
  }));

  // Top reps (admin only)
  let topReps: { name: string; value: number }[] = [];
  if (user.role === "ADMIN") {
    const repMap = new Map<string, { name: string; value: number }>();
    for (const d of wonDeals as any[]) {
      const cur = repMap.get(d.salesRepId) ?? { name: d.salesRep.name ?? "Unknown", value: 0 };
      cur.value += d.value;
      repMap.set(d.salesRepId, cur);
    }
    topReps = Array.from(repMap.values()).sort((a, b) => b.value - a.value).slice(0, 5);
  }

  // Commission summary (admin only)
  let commissionSummary: { status: string; total: number }[] = [];
  if (user.role === "ADMIN") {
    const comms = await prisma.commission.findMany();
    const byStatus = new Map<string, number>();
    for (const c of comms) byStatus.set(c.status, (byStatus.get(c.status) ?? 0) + c.amount);
    commissionSummary = Array.from(byStatus.entries()).map(([status, total]) => ({ status, total }));
  }

  // Partner summary: their leads and what they are owed.
  let partnerSummary: null | { leadsSent: number; leadsOpen: number; leadsWon: number; owed: number; paid: number } = null;
  if (user.role === "PARTNER") {
    const [leads, comms] = await Promise.all([
      prisma.lead.findMany({ where: { partner: { userId: user.id } }, select: { status: true, deal: { select: { stage: true } } } }),
      prisma.commission.findMany({ where: { partner: { userId: user.id } }, select: { status: true, amount: true } }),
    ]);
    partnerSummary = {
      leadsSent: leads.length,
      leadsOpen: leads.filter((l) => l.status === "SUBMITTED" || (l.status === "ACCEPTED" && l.deal && !["WON", "LOST"].includes(l.deal.stage))).length,
      leadsWon: leads.filter((l) => l.deal?.stage === "WON").length,
      owed: comms.filter((c) => c.status !== "Paid").reduce((a, c) => a + c.amount, 0),
      paid: comms.filter((c) => c.status === "Paid").reduce((a, c) => a + c.amount, 0),
    };
  }

  return NextResponse.json({
    partnerSummary,
    totalDeals: deals.length,
    wonDeals: wonDeals.length,
    totalRevenue,
    weightedPipeline,
    pipeline,
    topReps,
    commissionSummary,
  });
});
