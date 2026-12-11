import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// Without this, Next.js renders the route once at build time and the
// healthcheck always returns the same cached "ok", even if the app or DB is down.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", db: "ok", timestamp: new Date().toISOString() });
  } catch {
    return NextResponse.json(
      { status: "error", db: "unreachable", timestamp: new Date().toISOString() },
      { status: 503 }
    );
  }
}
