import { prisma } from "@/lib/db";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { hashToken } from "@/lib/tokens";
import { proposalResponse } from "@/lib/validation";
import { isExpired, publicView } from "@/lib/proposals";
import { getSettings } from "@/lib/settings";
import { allow } from "@/lib/rateLimit";
import { adminIds, notify } from "@/lib/notify";
import { audit } from "@/lib/audit";
import { emit } from "@/lib/webhooks";

export const dynamic = "force-dynamic";
type Ctx = { params: { token: string } };

const GONE = "This proposal link isn't valid any more. Ask your contact for a new one.";

async function load(token: string, req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",").pop()!.trim() || "local"; // the proxy appends the real client address last
  if (!allow(`proposal:${ip}`, 60, 60_000)) throw new HttpError(429, "Too many requests; try again in a minute");
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw new HttpError(404, GONE);
  const p = await prisma.proposal.findUnique({
    where: { linkHash: hashToken(token) },
    include: { deal: { select: { id: true, name: true, salesRepId: true, client: { select: { name: true } } } } },
  });
  if (!p) throw new HttpError(404, GONE);
  return p;
}

/** The client's view of a sent proposal (no sign-in; the link is the key). */
export const GET = route<Ctx>(async (req, { params }) => {
  const p = await load(params.token, req);
  if (!p.viewedAt && p.status === "SENT") {
    const first = await prisma.proposal.updateMany({ where: { id: p.id, viewedAt: null }, data: { viewedAt: new Date() } });
    if (first.count === 1) await notify([p.deal.salesRepId], { title: `Proposal #${p.number} was opened`, body: `${p.deal.client.name} opened "${p.title}".`, link: `/dashboard/proposals/${p.id}` });
  }
  const s = await getSettings();
  return json({ ...publicView(p), agencyName: s.agencyName, logoData: s.logoData });
});

/** Accept (with a typed name) or decline. Only once, and only before it expires. */
export const POST = route<Ctx>(async (req, { params }) => {
  const p = await load(params.token, req);
  const body = await parseBody(req as any, proposalResponse);
  if (p.status !== "SENT") throw new HttpError(409, "This proposal has already been answered");
  if (isExpired(p)) throw new HttpError(410, "This proposal has expired. Ask your contact for an updated one.");
  const accepted = body.action === "accept";
  const done = await prisma.proposal.updateMany({
    where: { id: p.id, status: "SENT", linkHash: p.linkHash },
    data: accepted
      ? { status: "ACCEPTED", respondedAt: new Date(), responderName: body.name }
      : { status: "DECLINED", respondedAt: new Date(), declineReason: body.reason ?? null },
  });
  if (done.count !== 1) throw new HttpError(409, "This proposal has already been answered");
  const who = accepted ? body.name : "The client";
  const title = accepted ? `Proposal #${p.number} accepted by ${body.name}` : `Proposal #${p.number} declined`;
  await notify(Array.from(new Set([p.deal.salesRepId, ...(await adminIds())])), {
    title, body: `${p.deal.client.name}: "${p.title}"${!accepted && body.reason ? ` — ${body.reason}` : ""}`, link: `/dashboard/proposals/${p.id}`, email: true,
  });
  await audit({ id: null, name: `${who} (client)` }, accepted ? "accept" : "decline", "Proposal", p.id, `${title} via the client link`, accepted ? { signedName: body.name } : { reason: body.reason ?? null });
  emit(accepted ? "proposal.accepted" : "proposal.declined", { id: p.id, number: p.number, dealId: p.deal.id, oneTimeTotal: p.oneTimeTotal, monthlyTotal: p.monthlyTotal, responderName: accepted ? body.name : null });
  return json({ status: accepted ? "ACCEPTED" : "DECLINED" });
});
