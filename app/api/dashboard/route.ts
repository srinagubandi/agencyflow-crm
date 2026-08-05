import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { STAGE_PROBABILITY } from "@/lib/utils";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as any;

  const where = user.role === "ADMIN" ? {} :
    user.role === "PARTNER" ? { partner: { userId: user.id } } :
    { salesRepId: user.id };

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

  return NextResponse.json({
    totalDeals: deals.length,
    wonDeals: wonDeals.length,
    totalRevenue,
    weightedPipeline,
    pipeline,
    topReps,
    commissionSummary,
  });
}
