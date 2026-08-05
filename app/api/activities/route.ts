import { getSession } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";


import { prisma } from "@/lib/db";

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const activity = await prisma.activity.create({
    data: { ...body, userId: session.id },
    include: { user: { select: { name: true } } },
  });
  return NextResponse.json(activity, { status: 201 });
}
