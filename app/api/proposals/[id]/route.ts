import { prisma } from "@/lib/db";
import { dealScope, HttpError, json, notFound, parseBody, requireRole, requireUser, route, SessionUser } from "@/lib/api";
import { proposalUpdate } from "@/lib/validation";
import { totals } from "@/lib/proposals";
import { audit, diff } from "@/lib/audit";

type Ctx = { params: { id: string } };

async function findScoped(user: SessionUser, id: string) {
  const p = await prisma.proposal.findFirst({
    where: { id, deal: dealScope(user) },
    include: { deal: { select: { id: true, name: true, stage: true, client: { select: { id: true, name: true } } } }, createdBy: { select: { name: true } } },
  });
  if (!p) throw notFound();
  return p;
}

export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const { linkHash, ...p } = await findScoped(user, params.id);
  return json({ ...p, hasLink: !!linkHash });
});

/**
 * Edits a draft. Editing a proposal that was already sent turns it back into
 * a draft and switches off its link, so a client never accepts a version
 * that changed after they saw it. Accepted or declined proposals are locked.
 */
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const before = await findScoped(user, params.id);
  if (before.status === "ACCEPTED" || before.status === "DECLINED") throw new HttpError(409, "This proposal has been answered and can't be changed. Duplicate it to make a new version.");
  const body = await parseBody(req, proposalUpdate);
  const items = (body.items ?? before.items) as any[];
  const discount = body.discount ?? before.discount;
  const t = totals(items, discount);
  const wasSent = before.status === "SENT";
  // Only move SENT -> DRAFT if nobody answered in the meantime.
  const res = await prisma.proposal.updateMany({
    where: { id: before.id, status: before.status },
    data: {
      ...body, items, discount, oneTimeTotal: t.oneTimeTotal, monthlyTotal: t.monthlyTotal,
      ...(wasSent ? { status: "DRAFT", linkHash: null, sentAt: null, viewedAt: null } : {}),
    },
  });
  if (res.count !== 1) throw new HttpError(409, "The client just answered this proposal; reload to see it.");
  const p = await prisma.proposal.findUniqueOrThrow({ where: { id: before.id } });
  const changes = diff(before, p, Object.keys(body));
  if (wasSent) changes.status = ["SENT", "DRAFT"];
  if (Object.keys(changes).length) await audit(user, "update", "Proposal", p.id, `Edited proposal #${p.number}${wasSent ? " (link switched off until it's sent again)" : ""}`, changes);
  const { linkHash, ...out } = p;
  return json({ ...out, hasLink: !!linkHash });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const p = await findScoped(user, params.id);
  if (p.status === "ACCEPTED") throw new HttpError(409, "Accepted proposals are kept as a record and can't be deleted");
  await prisma.proposal.delete({ where: { id: p.id } });
  await audit(user, "delete", "Proposal", p.id, `Deleted proposal #${p.number} "${p.title}"`);
  return json({ success: true });
});
