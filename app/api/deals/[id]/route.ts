import { getSession } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";


import { prisma } from "@/lib/db";
import { STAGE_PROBABILITY } from "@/lib/utils";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const deal = await prisma.deal.findUnique({
    where: { id: params.id },
    include: {
      client: true,
      salesRep: { select: { id: true, name: true, email: true } },
      partner: true,
      activities: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      tasks: { include: { assignee: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
    },
  });
  return NextResponse.json(deal);
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const updateData: any = { ...body };
  if (body.stage) updateData.probability = STAGE_PROBABILITY[body.stage] ?? 10;
  if (body.closeDate) updateData.closeDate = new Date(body.closeDate);
  if (body.closeDate === null) updateData.closeDate = null;
  if (body.value !== undefined) updateData.value = parseFloat(body.value);
  const deal = await prisma.deal.update({ where: { id: params.id }, data: updateData });
  return NextResponse.json(deal);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "PARTNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  await prisma.deal.delete({ where: { id: params.id } });
  return NextResponse.json({ success: true });
}
