import { prisma } from "@/lib/db";
import { emit } from "@/lib/webhooks";
import { HttpError, json, parseBody, partnerFor, requireRole, requireUser, route } from "@/lib/api";
import { findDuplicate } from "@/lib/duplicates";
import { adminIds, notify } from "@/lib/notify";
import { allow } from "@/lib/rateLimit";
import { leadCreate } from "@/lib/validation";
import { partnerView } from "@/lib/leads";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "PARTNER");
  if (user.role === "PARTNER") {
    const partner = await partnerFor(user);
    if (!partner) return json([]);
    const leads = await prisma.lead.findMany({ where: { partnerId: partner.id }, include: { deal: { select: { stage: true, value: true } } }, orderBy: { createdAt: "desc" } });
    return json(leads.map(partnerView));
  }
  const status = req.nextUrl.searchParams.get("status");
  const leads = await prisma.lead.findMany({
    where: status && ["SUBMITTED", "ACCEPTED", "REJECTED"].includes(status) ? { status: status as any } : {},
    include: {
      partner: { select: { id: true, name: true } },
      submittedBy: { select: { name: true } },
      reviewedBy: { select: { name: true } },
      deal: { select: { id: true, name: true, stage: true, value: true, salesRep: { select: { name: true } } } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
  return json(leads);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "PARTNER");
  const body = await parseBody(req, leadCreate);
  let partnerId: string;
  if (user.role === "PARTNER") {
    const partner = await partnerFor(user);
    if (!partner) throw new HttpError(403, "Your login isn't linked to a partner company yet. Ask an admin.");
    partnerId = partner.id; // partners can only submit for themselves
    if (!allow(`lead:${partnerId}`, 50, 24 * 60 * 60 * 1000)) throw new HttpError(429, "Too many leads today. Try again tomorrow.");
  } else {
    if (!body.partnerId) throw new HttpError(400, "Choose which partner referred this lead");
    partnerId = body.partnerId;
  }
  const dup = await findDuplicate(body);
  const lead = await prisma.lead.create({
    data: {
      partnerId,
      submittedById: user.id,
      companyName: body.companyName,
      contactName: body.contactName ?? null,
      email: body.email ?? null,
      phone: body.phone ?? null,
      website: body.website ?? null,
      notes: body.notes ?? null,
      duplicateNote: dup?.note ?? null,
    },
    include: { partner: { select: { name: true } } },
  });
  await notify(await adminIds(), {
    title: `New lead from ${lead.partner.name}: ${lead.companyName}`,
    body: dup ? `Possible duplicate. ${dup.note}.` : undefined,
    link: "/dashboard/leads",
    email: true,
  });
  emit("lead.submitted", { id: lead.id, companyName: lead.companyName, contactName: lead.contactName, email: lead.email, phone: lead.phone, website: lead.website, partnerId: lead.partnerId, possibleDuplicate: !!lead.duplicateNote });
  return json(user.role === "PARTNER" ? partnerView(lead) : lead, 201);
});
