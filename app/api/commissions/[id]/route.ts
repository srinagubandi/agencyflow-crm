import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role === "PARTNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json();
  if (body.payoutDate) body.payoutDate = new Date(body.payoutDate);
  if (body.amount) body.amount = parseFloat(body.amount);
  const commission = await prisma.commission.update({ where: { id: params.id }, data: body });
  return NextResponse.json(commission);
}

export async function DELETE(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await prisma.commission.delete({ where: { id: params.id } });
  return NextResponse.json({ success: true });
}
