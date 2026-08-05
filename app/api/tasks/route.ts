import { getSession } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";


import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session as any;
  const where = user.role === "ADMIN" ? {} : { assigneeId: user.id };
  const tasks = await prisma.task.findMany({
    where,
    include: {
      assignee: { select: { id: true, name: true } },
      deal: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json(tasks);
}

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const task = await prisma.task.create({
    data: {
      ...body,
      createdById: session.id,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
    },
    include: { assignee: { select: { id: true, name: true } } },
  });
  return NextResponse.json(task, { status: 201 });
}
