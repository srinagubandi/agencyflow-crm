import { prisma } from "@/lib/db";
import { dealScope, HttpError, json, notFound, requireRole, requireUser, route } from "@/lib/api";
import { newToken, appUrl } from "@/lib/tokens";
import { isExpired } from "@/lib/proposals";
import { audit } from "@/lib/audit";
import { emit } from "@/lib/webhooks";

type Ctx = { params: { id: string } };

/**
 * Marks a draft as sent and returns the private link for the client. Calling
 * it again on a sent proposal makes a new link; the old one stops working.
 */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const p = await prisma.proposal.findFirst({ where: { id: params.id, deal: dealScope(user) } });
  if (!p) throw notFound();
  if (p.status === "ACCEPTED" || p.status === "DECLINED") throw new HttpError(409, "This proposal has already been answered");
  if ((p.items as any[]).length === 0) throw new HttpError(400, "Add at least one line item before sending");
  if (isExpired(p)) throw new HttpError(400, "The 'valid until' date has passed; change it before sending");
  const { token, tokenHash } = newToken();
  const res = await prisma.proposal.updateMany({
    where: { id: p.id, status: p.status },
    data: { status: "SENT", linkHash: tokenHash, sentAt: p.status === "SENT" ? p.sentAt : new Date(), viewedAt: p.status === "SENT" ? p.viewedAt : null },
  });
  if (res.count !== 1) throw new HttpError(409, "The client just answered this proposal; reload to see it.");
  const link = appUrl(`/p/${token}`, req.nextUrl.origin);
  await audit(user, "send", "Proposal", p.id, `${p.status === "SENT" ? "Made a new link for" : "Sent"} proposal #${p.number} "${p.title}"`);
  if (p.status !== "SENT") emit("proposal.sent", { id: p.id, number: p.number, dealId: p.dealId, oneTimeTotal: p.oneTimeTotal, monthlyTotal: p.monthlyTotal });
  return json({ link });
});
