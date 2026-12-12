"use client";
import { format } from "date-fns";
import { totals, Item } from "@/lib/proposals";

export const STATUS_STYLE: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  SENT: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  ACCEPTED: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
  DECLINED: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n ?? 0);

/** The proposal as the client sees it; also used as the live preview while editing. */
export default function ProposalDocument({ p, agencyName, logoData, clientName }: { p: any; agencyName: string; logoData?: string | null; clientName: string }) {
  const items: Item[] = (p.items ?? []).map((i: any) => ({ ...i, quantity: Number(i.quantity) || 0, unitPrice: Number(i.unitPrice) || 0 }));
  const t = totals(items, Number(p.discount) || 0);
  return (
    <article className="bg-white text-slate-900 rounded-xl border border-slate-200 p-6 sm:p-10 space-y-6 print:border-0 print:p-0" data-testid="proposal-document">
      <header className="flex items-start justify-between gap-4">
        <div>
          {logoData ? <img src={logoData} alt={agencyName} className="h-10 w-auto mb-2" /> : <p className="text-lg font-bold">{agencyName}</p>}
          <p className="text-xs text-slate-500">Proposal{p.number ? ` #${p.number}` : ""} for {clientName}</p>
        </div>
        {p.validUntil && <p className="text-xs text-slate-500 text-right">Valid until<br /><span className="font-medium text-slate-700">{format(new Date(p.validUntil), "MMMM d, yyyy")}</span></p>}
      </header>
      <h1 className="text-2xl font-bold">{p.title || "Untitled proposal"}</h1>
      {p.intro && <p className="whitespace-pre-wrap text-sm leading-relaxed">{p.intro}</p>}
      <table className="w-full text-sm">
        <thead><tr className="border-b border-slate-300 text-xs text-slate-500"><th className="text-left py-2">Item</th><th className="hidden sm:table-cell text-right py-2 w-16">Qty</th><th className="hidden sm:table-cell text-right py-2 w-28">Price</th><th className="text-right py-2 pl-3 w-28">Amount</th></tr></thead>
        <tbody>
          {items.map((i, k) => (
            <tr key={k} className="border-b border-slate-100 align-top">
              <td className="py-2 whitespace-pre-wrap">{i.description}{i.recurring && <span className="ml-2 text-[10px] uppercase tracking-wide text-slate-500">monthly</span>}
                <span className="sm:hidden block text-xs text-slate-500">{i.quantity} × {money(i.unitPrice)}</span></td>
              <td className="hidden sm:table-cell py-2 text-right">{i.quantity}</td>
              <td className="hidden sm:table-cell py-2 pl-2 text-right">{money(i.unitPrice)}</td>
              <td className="py-2 pl-3 text-right whitespace-nowrap">{money(i.quantity * i.unitPrice)}{i.recurring ? "/mo" : ""}</td>
            </tr>
          ))}
          {items.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-slate-400">No items yet</td></tr>}
        </tbody>
      </table>
      <div className="ml-auto w-full sm:w-72 text-sm space-y-1" data-testid="proposal-totals">
        {t.oneTimeGross > 0 && <div className="flex justify-between"><span>One-time</span><span>{money(t.oneTimeGross)}</span></div>}
        {t.appliedDiscount > 0 && <div className="flex justify-between text-green-700"><span>Discount</span><span>−{money(t.appliedDiscount)}</span></div>}
        {(t.oneTimeGross > 0 || t.monthlyTotal === 0) && <div className="flex justify-between font-semibold border-t border-slate-300 pt-1"><span>Total due</span><span>{money(t.oneTimeTotal)}</span></div>}
        {t.monthlyTotal > 0 && <div className="flex justify-between font-semibold"><span>Monthly</span><span>{money(t.monthlyTotal)}/mo</span></div>}
      </div>
      {p.terms && <section><h2 className="text-sm font-semibold mb-1">Terms</h2><p className="whitespace-pre-wrap text-xs text-slate-600 leading-relaxed">{p.terms}</p></section>}
    </article>
  );
}
