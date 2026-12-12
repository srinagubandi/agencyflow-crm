import { prisma } from "@/lib/db";
import { HttpError, partnerFor, requireRole, requireUser, route } from "@/lib/api";

export const dynamic = "force-dynamic";

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV commission statement: partners get their own; admins pass ?partnerId=. Optional ?from=&to= (YYYY-MM-DD). */
export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "PARTNER");
  const sp = req.nextUrl.searchParams;
  let partnerId: string | null;
  if (user.role === "PARTNER") {
    partnerId = (await partnerFor(user))?.id ?? null;
    if (!partnerId) throw new HttpError(403, "Your login isn't linked to a partner company");
  } else {
    partnerId = sp.get("partnerId");
    if (!partnerId) throw new HttpError(400, "partnerId is required");
  }
  const partner = await prisma.partner.findUnique({ where: { id: partnerId } });
  if (!partner) throw new HttpError(404, "Not found");
  const range: any = {};
  const from = sp.get("from"), to = sp.get("to");
  if (from && !isNaN(Date.parse(from))) range.gte = new Date(from);
  if (to && !isNaN(Date.parse(to))) range.lte = new Date(to + "T23:59:59.999Z");
  const rows = await prisma.commission.findMany({
    where: { partnerId, ...(Object.keys(range).length ? { createdAt: range } : {}) },
    include: { deal: { select: { name: true, client: { select: { name: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const lines = [["Date", "Client", "Deal", "Description", "Amount", "Status", "Paid on"].join(",")];
  const totals: Record<string, number> = { Pending: 0, Approved: 0, Paid: 0 };
  for (const c of rows) {
    totals[c.status] += c.amount;
    lines.push([
      c.createdAt.toISOString().slice(0, 10), c.deal.client.name, c.deal.name, c.notes ?? "",
      c.amount.toFixed(2), c.status, c.payoutDate ? c.payoutDate.toISOString().slice(0, 10) : "",
    ].map(csvCell).join(","));
  }
  lines.push("");
  for (const [k, v] of Object.entries(totals)) lines.push(["", "", "", `Total ${k}`, v.toFixed(2), "", ""].map(csvCell).join(","));
  const filename = `commissions-${partner.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`;
  return new Response(lines.join("\n") + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
  });
});
