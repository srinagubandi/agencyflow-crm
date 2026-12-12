import { Proposal } from "@prisma/client";

export type Item = { description: string; quantity: number; unitPrice: number; recurring: boolean };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** One-time total (after discount, never below 0) and monthly total. The discount applies to one-time items only. */
export function totals(items: Item[], discount: number) {
  // Each line is rounded to cents first, so the total always equals the lines shown.
  const line = (i: Item) => r2(i.quantity * i.unitPrice + 1e-9);
  const oneTimeGross = r2(items.filter((i) => !i.recurring).reduce((a, i) => a + line(i), 0));
  const monthlyTotal = r2(items.filter((i) => i.recurring).reduce((a, i) => a + line(i), 0));
  const appliedDiscount = Math.min(r2(discount), oneTimeGross);
  return { oneTimeGross, appliedDiscount, oneTimeTotal: r2(oneTimeGross - appliedDiscount), monthlyTotal };
}

/** A proposal past the end of its "valid until" day (UTC) can't be accepted. */
export const isExpired = (p: Pick<Proposal, "validUntil">, now = new Date()) =>
  !!p.validUntil && now.getTime() > Date.UTC(p.validUntil.getUTCFullYear(), p.validUntil.getUTCMonth(), p.validUntil.getUTCDate(), 23, 59, 59, 999);

/** What the client sees: no internal ids beyond what the page needs. */
export function publicView(p: Proposal & { deal: { client: { name: string } } }) {
  return {
    number: p.number, title: p.title, intro: p.intro, terms: p.terms, items: p.items, discount: p.discount,
    ...totals(p.items as Item[], p.discount),
    validUntil: p.validUntil, status: p.status, expired: p.status === "SENT" && isExpired(p),
    clientName: p.deal.client.name, sentAt: p.sentAt, respondedAt: p.respondedAt, responderName: p.responderName,
  };
}
