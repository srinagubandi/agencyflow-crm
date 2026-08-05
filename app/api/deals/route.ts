import { NextRequest, NextResponse } from "next/server";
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
    include: {
      client: { select: { id: true, name: true } },
      salesRep: { select: { id: true, name: true } },
      partner: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(deals);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as any;
  if (user.role === "PARTNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json();
  const stage = body.stage ?? "LEAD";
  const deal = await prisma.deal.create({
    data: {
      name: body.name,
      value: parseFloat(body.value ?? 0),
      stage,
      probability: STAGE_PROBABILITY[stage] ?? 10,
      closeDate: body.closeDate ? new Date(body.closeDate) : null,
      notes: body.notes,
      clientId: body.clientId,
      salesRepId: user.role === "ADMIN" && body.salesRepId ? body.salesRepId : user.id,
      partnerId: body.partnerId || null,
    },
    include: { client: { select: { id: true, name: true } }, salesRep: { select: { id: true, name: true } } },
  });
  return NextResponse.json(deal, { status: 201 });
}
