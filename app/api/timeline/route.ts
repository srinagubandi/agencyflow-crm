import { prisma } from "@/lib/db";
import { dealScope, findScopedDeal, HttpError, json, notFound, requireRole, requireUser, route } from "@/lib/api";

export const dynamic = "force-dynamic";

type Event = { id: string; kind: string; type?: string; text: string; by?: string | null; at: Date; dealId?: string; dealName?: string; meta?: any };

/**
 * Everything that happened on a deal (?dealId=) or across a client's deals
 * (?clientId=), newest first. Staff only. Reps only get events from their own
 * deals (and the commissions on them, as on the commissions page); revenue is admin-only.
 */
export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const admin = user.role === "ADMIN";
  const sp = req.nextUrl.searchParams;
  const dealId = sp.get("dealId");
  const clientId = sp.get("clientId");
  if (!dealId === !clientId) throw new HttpError(400, "Pass exactly one of dealId or clientId");

  let dealWhere: any;
  if (dealId) {
    await findScopedDeal(user, dealId);
    dealWhere = { id: dealId };
  } else {
    const client = await prisma.client.findUnique({ where: { id: clientId! }, select: { id: true } });
    if (!client) throw notFound();
    dealWhere = { clientId, ...dealScope(user) };
  }

  const deals = await prisma.deal.findMany({
    where: dealWhere,
    select: {
      id: true, name: true, createdAt: true,
      activities: { include: { user: { select: { name: true } } } },
      tasks: { include: { createdBy: { select: { name: true } }, assignee: { select: { name: true } } } },
      commissions: { include: { partner: { select: { name: true } } } },
      lead: { include: { partner: { select: { name: true } }, reviewedBy: { select: { name: true } } } },
      proposals: { include: { createdBy: { select: { name: true } } } },
    },
  });

  const events: Event[] = [];
  for (const d of deals) {
    const base = { dealId: d.id, dealName: d.name };
    for (const a of d.activities) events.push({ id: `a:${a.id}`, kind: "activity", type: a.type, text: a.notes, by: a.user?.name, at: a.createdAt, ...base });
    for (const t of d.tasks) {
      events.push({
        id: `t:${t.id}`, kind: "task", text: t.title, by: t.createdBy?.name, at: t.createdAt, ...base,
        meta: { assignee: t.assignee?.name, completed: t.completed, dueDate: t.dueDate },
      });
    }
    for (const c of d.commissions) {
      events.push({ id: `c:${c.id}`, kind: "commission", text: c.notes ?? "Commission", at: c.createdAt, ...base, meta: { amount: c.amount, status: c.status, partner: c.partner?.name } });
    }
    for (const p of d.proposals) {
      const meta = { proposalId: p.id, number: p.number, oneTimeTotal: p.oneTimeTotal, monthlyTotal: p.monthlyTotal };
      events.push({ id: `p:${p.id}`, kind: "proposal", text: `Proposal #${p.number} "${p.title}" started`, by: p.createdBy?.name, at: p.createdAt, ...base, meta });
      if (p.sentAt) events.push({ id: `ps:${p.id}`, kind: "proposal", text: `Proposal #${p.number} sent`, at: p.sentAt, ...base, meta });
      if (p.viewedAt) events.push({ id: `pv:${p.id}`, kind: "proposal", text: `Proposal #${p.number} opened by the client`, at: p.viewedAt, ...base, meta });
      if (p.respondedAt) {
        const text = p.status === "ACCEPTED" ? `Proposal #${p.number} accepted by ${p.responderName}` : `Proposal #${p.number} declined${p.declineReason ? `: ${p.declineReason}` : ""}`;
        events.push({ id: `pr:${p.id}`, kind: "proposal", text, at: p.respondedAt, ...base, meta });
      }
    }
    if (d.lead) {
      events.push({ id: `l:${d.lead.id}`, kind: "lead", text: `Lead sent by ${d.lead.partner.name}`, at: d.lead.createdAt, ...base });
      if (d.lead.reviewedAt) events.push({ id: `la:${d.lead.id}`, kind: "lead", text: "Lead accepted", by: d.lead.reviewedBy?.name, at: d.lead.reviewedAt, ...base });
    }
  }
  if (clientId && admin) {
    const rev = await prisma.revenueEntry.findMany({ where: { clientId } });
    for (const r of rev) {
      events.push({ id: `r:${r.id}`, kind: "revenue", text: `Revenue for ${r.year}-${String(r.month).padStart(2, "0")}`, at: r.createdAt, meta: { amount: r.amount } });
    }
  }
  events.sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
  return json(events.slice(0, 300));
});
