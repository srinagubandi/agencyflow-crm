import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { emit } from "@/lib/webhooks";
import { assertStaffUser, HttpError, json, notFound, parseBody, partnerFor, requireRole, requireUser, route } from "@/lib/api";
import { onLeadAccepted } from "@/lib/commissions";
import { notify, partnerUserId } from "@/lib/notify";
import { leadDecision } from "@/lib/validation";

type Ctx = { params: { id: string } };

export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const lead = await prisma.lead.findUnique({ where: { id: params.id }, include: { partner: true, deal: true } });
  if (!lead) throw notFound();
  return json(lead);
});

/** Admin accepts (creates client + deal) or rejects a submitted lead. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, leadDecision);
  const lead = await prisma.lead.findUnique({ where: { id: params.id } });
  if (!lead) throw notFound();
  if (lead.status !== "SUBMITTED") throw new HttpError(409, "This lead has already been reviewed");

  if (body.action === "reject") {
    const done = await prisma.lead.updateMany({
      where: { id: lead.id, status: "SUBMITTED" },
      data: { status: "REJECTED", rejectReason: body.reason, reviewedById: user.id, reviewedAt: new Date() },
    });
    if (done.count !== 1) throw new HttpError(409, "This lead has already been reviewed");
    const uid = await partnerUserId(lead.partnerId);
    if (uid) await notify([uid], { title: `Lead not accepted: ${lead.companyName}`, body: body.reason, link: "/dashboard/leads", email: true });
    await audit(user, "reject", "Lead", lead.id, `Declined lead ${lead.companyName}`, { reason: body.reason });
    emit("lead.declined", { id: lead.id, companyName: lead.companyName, partnerId: lead.partnerId, reason: body.reason });
    return json({ status: "REJECTED" });
  }

  const salesRepId = body.salesRepId ?? user.id;
  if (salesRepId !== user.id) await assertStaffUser(salesRepId);
  const deal = await prisma.$transaction(async (tx) => {
    const claimed = await tx.lead.updateMany({ where: { id: lead.id, status: "SUBMITTED" }, data: { status: "ACCEPTED", reviewedById: user.id, reviewedAt: new Date() } });
    if (claimed.count !== 1) throw new HttpError(409, "This lead has already been reviewed");
    let clientId = body.clientId ?? null;
    if (clientId) {
      if (!(await tx.client.findUnique({ where: { id: clientId } }))) throw new HttpError(400, "Client not found");
    } else {
      const client = await tx.client.create({
        data: {
          name: lead.companyName,
          website: lead.website,
          phone: lead.phone,
          contacts: lead.contactName ? { create: [{ name: lead.contactName, email: lead.email, phone: lead.phone }] } : undefined,
        },
      });
      clientId = client.id;
    }
    const deal = await tx.deal.create({
      data: {
        name: body.dealName ?? lead.companyName,
        value: body.value ?? 0,
        stage: "LEAD",
        probability: 10,
        notes: lead.notes,
        clientId,
        salesRepId,
        partnerId: lead.partnerId,
      },
    });
    await tx.lead.update({ where: { id: lead.id }, data: { dealId: deal.id } });
    return deal;
  });

  await audit(user, "accept", "Lead", lead.id, `Accepted lead ${lead.companyName}; created deal ${deal.name}`);
  emit("lead.accepted", { id: lead.id, companyName: lead.companyName, partnerId: lead.partnerId, dealId: deal.id, clientId: deal.clientId });
  emit("deal.created", { id: deal.id, name: deal.name, value: deal.value, stage: deal.stage, clientId: deal.clientId, salesRepId: deal.salesRepId, partnerId: deal.partnerId, leadId: lead.id });
  await onLeadAccepted(lead.id);
  const uid = await partnerUserId(lead.partnerId);
  if (uid) await notify([uid], { title: `Lead accepted: ${lead.companyName}`, link: "/dashboard/leads", email: true });
  if (salesRepId !== user.id) await notify([salesRepId], { title: `New deal assigned to you: ${deal.name}`, link: "/dashboard/deals", email: true });
  return json({ status: "ACCEPTED", dealId: deal.id, clientId: deal.clientId });
});
