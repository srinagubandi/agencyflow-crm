import { prisma } from "@/lib/db";
import { HttpError, json, requireRole, requireUser, route } from "@/lib/api";
import { csvResponse, toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

/**
 * The audit log, newest first (admin). Filters: entity, actorId, entityId,
 * q (text in the summary), from/to (YYYY-MM-DD). Pages of 50 with ?cursor=.
 * ?format=csv downloads everything that matches (up to 10,000 rows).
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const sp = req.nextUrl.searchParams;
  const where: any = {};
  if (sp.get("entity")) where.entity = sp.get("entity");
  if (sp.get("entityId")) where.entityId = sp.get("entityId");
  if (sp.get("actorId")) where.actorId = sp.get("actorId");
  if (sp.get("q")) where.summary = { contains: sp.get("q")!.slice(0, 100), mode: "insensitive" };
  const from = sp.get("from"), to = sp.get("to");
  if (from || to) {
    where.createdAt = {};
    if (from) { if (isNaN(Date.parse(from))) throw new HttpError(400, "Bad 'from' date"); where.createdAt.gte = new Date(from + "T00:00:00Z"); }
    if (to) { if (isNaN(Date.parse(to))) throw new HttpError(400, "Bad 'to' date"); where.createdAt.lte = new Date(to + "T23:59:59.999Z"); }
  }

  if (sp.get("format") === "csv") {
    const rows = await prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10_000 });
    return csvResponse(
      toCsv(["When (UTC)", "Who", "Action", "Record type", "Record id", "Summary", "Changes"],
        rows.map((r) => [r.createdAt.toISOString().replace("T", " ").slice(0, 19), r.actorName ?? "", r.action, r.entity, r.entityId, r.summary, r.changes ? JSON.stringify(r.changes) : ""])),
      `audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  }

  const cursor = sp.get("cursor");
  const items = await prisma.auditLog.findMany({
    where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 51,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const more = items.length > 50;
  return json({ items: items.slice(0, 50), nextCursor: more ? items[49].id : null });
});
