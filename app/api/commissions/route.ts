import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as any;
  let where = {};
  if (user.role === "PARTNER") {
    const partner = await prisma.partner.findFirst({ where: { userId: user.id } });
    where = partner ? { partnerId: partner.id } : { id: "none" };
  }
  const commissions = await prisma.commission.findMany({
    where,
    include: {
      deal: { select: { id: true, name: true, client: { select: { name: true } } } },
      partner: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(commissions);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role === "PARTNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json();
  const commission = await prisma.commission.create({
    data: {
      ...body,
      amount: parseFloat(body.amount),
      payoutDate: body.payoutDate ? new Date(body.payoutDate) : null,
    },
    include: { deal: { select: { name: true } }, partner: { select: { name: true } } },
  });
  return NextResponse.json(commission, { status: 201 });
}
