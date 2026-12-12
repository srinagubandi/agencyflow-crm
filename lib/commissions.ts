import { Partner } from "@prisma/client";
import { prisma } from "@/lib/db";
import { adminIds, notify, partnerUserId } from "@/lib/notify";
import { formatCurrency } from "@/lib/utils";
import { getStages } from "@/lib/stages";
import { emit } from "@/lib/webhooks";

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Commission for one base amount under a partner's rate (percentage of base, or a flat fee). */
export function commissionAmount(partner: Pick<Partner, "commissionType" | "commissionRate">, base: number) {
  return partner.commissionType === "PERCENTAGE" ? round2((base * partner.commissionRate) / 100) : round2(partner.commissionRate);
}

/** Creates a commission once per event key; returns null if it already exists. */
async function createOnce(data: { dealId: string; partnerId: string; amount: number; notes: string; autoKey: string }) {
  try {
    const c = await prisma.commission.create({ data: { ...data, status: "Pending" } });
    emit("commission.created", { id: c.id, dealId: c.dealId, partnerId: c.partnerId, amount: c.amount, status: c.status, notes: c.notes, automatic: true });
    return c;
  } catch (e: any) {
    if (e?.code === "P2002") return null; // already created for this event
    throw e;
  }
}

async function announce(partnerId: string, amount: number, why: string) {
  const uid = await partnerUserId(partnerId);
  if (uid) await notify([uid], { title: `New commission: ${formatCurrency(amount)}`, body: why, link: "/dashboard/commissions", email: true });
  await notify(await adminIds(), { title: `Commission to review: ${formatCurrency(amount)}`, body: why, link: "/dashboard/commissions" });
}

/**
 * Called after a deal's stage changes. Entering WON stamps wonAt and, for
 * DEAL_WON partners, creates the commission. Leaving WON removes an automatic
 * commission that is still Pending (approved or paid ones are left for an admin).
 */
export async function onDealStageChange(dealId: string, before: string | null, after: string, actorId?: string) {
  if (before === after) return;
  const deal = await prisma.deal.findUnique({ where: { id: dealId }, include: { partner: true } });
  if (!deal) return;
  const hookData = { id: deal.id, name: deal.name, value: deal.value, clientId: deal.clientId, partnerId: deal.partnerId, salesRepId: deal.salesRepId, from: before, to: after };
  if (before) emit("deal.stage_changed", hookData);
  if (after === "WON") emit("deal.won", hookData);
  if (after === "LOST") emit("deal.lost", hookData);
  if (actorId) {
    const stages = await getStages();
    const label = (s: string) => stages.find((x) => x.stage === s)?.label ?? s;
    await prisma.activity.create({
      data: { dealId, userId: actorId, type: "STAGE_CHANGE", notes: before ? `Moved from ${label(before)} to ${label(after)}` : `Created in ${label(after)}` },
    });
  }
  // Reports date lost deals by lostAt; leaving Lost clears it.
  if (after === "LOST" && !deal.lostAt) await prisma.deal.update({ where: { id: dealId }, data: { lostAt: new Date() } });
  else if (before === "LOST" && after !== "LOST") await prisma.deal.update({ where: { id: dealId }, data: { lostAt: null } });
  if (after === "WON") {
    if (!deal.wonAt) await prisma.deal.update({ where: { id: dealId }, data: { wonAt: new Date() } });
    const pUid = await partnerUserId(deal.partnerId);
    if (pUid) await notify([pUid], { title: `Your referral ${deal.name} was won`, link: "/dashboard/leads", email: true });
    if (deal.partner && deal.partner.commissionTrigger === "DEAL_WON") {
      const amount = commissionAmount(deal.partner, deal.value);
      const c = await createOnce({
        dealId, partnerId: deal.partner.id, amount, autoKey: `won:${dealId}`,
        notes: deal.partner.commissionType === "PERCENTAGE"
          ? `${deal.partner.commissionRate}% of ${formatCurrency(deal.value)} (deal won)`
          : `Flat fee (deal won)`,
      });
      if (c) await announce(deal.partner.id, amount, `${deal.name} was won.`);
    }
  } else if (before === "WON") {
    // Pending automatic commissions on this deal go; approved or paid ones stay for an admin.
    // wonAt is kept, so moving a deal out of Won by mistake and back doesn't restart a monthly window.
    await prisma.commission.deleteMany({ where: { dealId, status: "Pending", OR: [{ autoKey: `won:${dealId}` }, { autoKey: { startsWith: "rev:" } }] } });
  }
}

/**
 * Keeps a won deal's automatic commission in line after its value or partner is
 * edited. Only a still-Pending automatic commission is changed or removed.
 */
export async function syncWonCommission(dealId: string) {
  const deal = await prisma.deal.findUnique({ where: { id: dealId }, include: { partner: true } });
  if (!deal || deal.stage !== "WON") return;
  const autoKey = `won:${dealId}`;
  const existing = await prisma.commission.findUnique({ where: { autoKey } });
  const eligible = deal.partner && deal.partner.commissionTrigger === "DEAL_WON";
  if (existing && existing.status !== "Pending") return;
  if (!eligible) {
    if (existing) await prisma.commission.deleteMany({ where: { id: existing.id, status: "Pending" } });
    return;
  }
  const amount = commissionAmount(deal.partner!, deal.value);
  if (existing) {
    if (existing.amount !== amount || existing.partnerId !== deal.partner!.id) {
      await prisma.commission.updateMany({ where: { id: existing.id, status: "Pending" }, data: { amount, partnerId: deal.partner!.id } });
    }
  } else {
    await onDealStageChange(dealId, null, "WON");
  }
}

/** Called when an admin accepts a lead; pays LEAD_ACCEPTED partners their fee. */
export async function onLeadAccepted(leadId: string) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { partner: true } });
  if (!lead?.dealId || lead.partner.commissionTrigger !== "LEAD_ACCEPTED") return;
  // A percentage has no base yet when a lead is accepted, so this trigger always pays the flat rate.
  const amount = round2(lead.partner.commissionRate);
  const c = await createOnce({ dealId: lead.dealId, partnerId: lead.partnerId, amount, autoKey: `lead:${leadId}`, notes: "Flat fee (lead accepted)" });
  if (c) await announce(lead.partnerId, amount, `Lead ${lead.companyName} was accepted.`);
}

/**
 * Called after a client's monthly revenue is saved. For each won deal with a
 * RECURRING partner on that client, inside the partner's month window, creates
 * or updates that month's commission. Approved or paid ones are never changed.
 */
export async function onRevenueSaved(entry: { id: string; clientId: string | null; year: number; month: number; amount: number }) {
  if (!entry.clientId) return;
  const deals = await prisma.deal.findMany({
    where: { clientId: entry.clientId, stage: "WON", partner: { commissionTrigger: "RECURRING" } },
    include: { partner: true },
    orderBy: { wonAt: "asc" },
  });
  const monthIndex = entry.year * 12 + (entry.month - 1);
  const label = `${entry.year}-${String(entry.month).padStart(2, "0")}`;
  // One commission per partner, client and month: a partner with two won deals on the
  // same client is paid once on that month's revenue, not once per deal.
  const covering = new Map<string, (typeof deals)[number]>();
  for (const deal of deals) {
    if (!deal.partner || !deal.wonAt || covering.has(deal.partner.id)) continue;
    const n = monthIndex - (deal.wonAt.getUTCFullYear() * 12 + deal.wonAt.getUTCMonth()); // 0 = month won
    if (n < 0) continue;
    if (deal.partner.recurringMonths != null && n >= deal.partner.recurringMonths) continue;
    covering.set(deal.partner.id, deal);
  }
  for (const deal of Array.from(covering.values())) {
    const partner = deal.partner!;
    const amount = commissionAmount(partner, entry.amount);
    const autoKey = `rev:${partner.id}:${entry.clientId}:${label}`;
    const existing = await prisma.commission.findUnique({ where: { autoKey } });
    if (existing) {
      // Only a still-Pending one follows the revenue; the status check is in the write itself.
      if (existing.amount !== amount) await prisma.commission.updateMany({ where: { id: existing.id, status: "Pending" }, data: { amount } });
      continue;
    }
    const c = await createOnce({
      dealId: deal.id, partnerId: partner.id, amount, autoKey,
      notes: `${partner.commissionType === "PERCENTAGE" ? `${partner.commissionRate}% of` : "Flat fee on"} ${formatCurrency(entry.amount)} revenue, ${label}`,
    });
    if (c) await announce(partner.id, amount, `${label} revenue from ${deal.name}.`);
  }
}

/** New partners earn monthly on the client's payments for 12 months unless set otherwise (Sri's choice, Dec 2026). */
export const DEFAULT_RECURRING_MONTHS = 12;
/** Flat-fee partners default to "deal won": a flat fee every month would be a different deal. */
export function withCommissionDefaults<T extends { commissionType?: string; commissionTrigger?: string; recurringMonths?: number | null }>(body: T) {
  const commissionTrigger = (body.commissionTrigger ?? (body.commissionType === "FIXED" ? "DEAL_WON" : "RECURRING")) as "DEAL_WON" | "LEAD_ACCEPTED" | "RECURRING";
  const recurringMonths = commissionTrigger === "RECURRING" && body.recurringMonths === undefined ? DEFAULT_RECURRING_MONTHS : body.recurringMonths;
  return { ...body, commissionTrigger, recurringMonths };
}

/** A lead has no value when it's accepted, so "lead accepted" only works with a flat fee. */
export function checkTriggerType(p: { commissionType?: string | null; commissionTrigger?: string | null }) {
  return !(p.commissionTrigger === "LEAD_ACCEPTED" && p.commissionType === "PERCENTAGE");
}
