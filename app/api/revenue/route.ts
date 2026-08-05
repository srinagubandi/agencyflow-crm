import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const year = parseInt(req.nextUrl.searchParams.get("year") ?? String(new Date().getFullYear()));
  const entries = await prisma.revenueEntry.findMany({
    where: { year },
    include: { client: { select: { id: true, name: true } } },
    orderBy: { month: "asc" },
  });
  return NextResponse.json(entries);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if ((session.user as any).role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json();
  const existing = await prisma.revenueEntry.findFirst({
    where: { year: body.year, month: body.month, clientId: body.clientId ?? null },
  });
  let entry;
  if (existing) {
    entry = await prisma.revenueEntry.update({ where: { id: existing.id }, data: { amount: parseFloat(body.amount) } });
  } else {
    entry = await prisma.revenueEntry.create({ data: { ...body, amount: parseFloat(body.amount) } });
  }
  return NextResponse.json(entry);
}
