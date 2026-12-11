import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import { z, ZodError } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export type Role = "ADMIN" | "SALES_REP" | "PARTNER";
export type SessionUser = { id: string; role: Role; name?: string | null; email?: string | null };

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const unauthorized = () => new HttpError(401, "Unauthorized");
export const forbidden = () => new HttpError(403, "Forbidden");
export const notFound = () => new HttpError(404, "Not found");

/** Returns the signed-in user or throws 401. */
export async function requireUser(): Promise<SessionUser> {
  const session = await getServerSession(authOptions);
  const user = session?.user as any;
  if (!user?.id || !user?.role) throw unauthorized();
  return { id: user.id, role: user.role, name: user.name, email: user.email };
}

/** Throws 403 unless the user has one of the given roles. */
export function requireRole(user: SessionUser, ...roles: Role[]) {
  if (!roles.includes(user.role)) throw forbidden();
}

export const isStaff = (user: SessionUser) => user.role === "ADMIN" || user.role === "SALES_REP";

/** Parses a JSON body against a schema; unknown fields are dropped. */
export async function parseBody<S extends z.ZodTypeAny>(req: NextRequest, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
  return schema.parse(raw);
}

/** The Partner record linked to a PARTNER user, or null. */
export async function partnerFor(user: SessionUser) {
  if (user.role !== "PARTNER") return null;
  return prisma.partner.findFirst({ where: { userId: user.id } });
}

/** Prisma `where` limiting deals to those the user may see. */
export function dealScope(user: SessionUser): Prisma.DealWhereInput {
  if (user.role === "ADMIN") return {};
  if (user.role === "PARTNER") return { partner: { userId: user.id } };
  return { salesRepId: user.id };
}

/** Loads a deal the user may see, or throws 404 (never reveals that it exists). */
export async function findScopedDeal(user: SessionUser, id: string) {
  const deal = await prisma.deal.findFirst({ where: { id, ...dealScope(user) } });
  if (!deal) throw notFound();
  return deal;
}

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response>;

/** Wraps a route handler: maps auth, validation and database errors to clean JSON responses. */
export function route<C = any>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      // Let Next.js's own control-flow errors through (e.g. its build-time "this route is dynamic" signal).
      if ((err as any)?.digest === "DYNAMIC_SERVER_USAGE") throw err;
      if (err instanceof HttpError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      if (err instanceof ZodError) {
        return NextResponse.json(
          { error: "Invalid input", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
          { status: 400 }
        );
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2025") return NextResponse.json({ error: "Not found" }, { status: 404 });
        if (err.code === "P2002") return NextResponse.json({ error: "Already exists" }, { status: 409 });
        if (err.code === "P2003") return NextResponse.json({ error: "Referenced record does not exist" }, { status: 400 });
      }
      console.error(err);
      return NextResponse.json({ error: "Server error" }, { status: 500 });
    }
  };
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

/** Throws 400 unless the id belongs to an ADMIN or SALES_REP user. */
export async function assertStaffUser(id: string) {
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || (u.role !== "ADMIN" && u.role !== "SALES_REP")) {
    throw new HttpError(400, "Assignee must be a staff user");
  }
}
