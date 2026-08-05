import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const activity = await prisma.activity.create({
    data: { ...body, userId: (session.user as any).id },
    include: { user: { select: { name: true } } },
  });
  return NextResponse.json(activity, { status: 201 });
}
