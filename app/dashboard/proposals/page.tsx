"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { formatCurrency } from "@/lib/utils";
import { STATUS_STYLE } from "@/components/ProposalDocument";

export default function ProposalsPage() {
  const [list, setList] = useState<any[] | null>(null);
  const [status, setStatus] = useState("");
  useEffect(() => { fetch("/api/proposals").then((r) => r.json()).then((d) => setList(Array.isArray(d) ? d : [])); }, []);
  const shown = (list ?? []).filter((p) => !status || p.status === status);
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-foreground">Proposals</h1><p className="text-sm text-muted-foreground mt-0.5">Start a proposal from a deal&apos;s page.</p></div>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="border border-input rounded-lg px-2 h-8 text-sm bg-background w-fit">
          <option value="">All</option><option value="DRAFT">Drafts</option><option value="SENT">Sent</option><option value="ACCEPTED">Accepted</option><option value="DECLINED">Declined</option>
        </select>
      </div>
      <div className="bg-card border border-border rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50"><tr>{["#", "Proposal", "Deal", "One-time", "Monthly", "Status", "Updated"].map((h) => <th key={h} className={`text-left px-4 py-2 text-xs font-semibold text-muted-foreground ${["#", "Deal", "Monthly", "Updated"].includes(h) ? "hidden sm:table-cell" : ""}`}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {shown.map((p) => (
              <tr key={p.id} data-testid="proposal-row">
                <td className="hidden sm:table-cell px-4 py-2 text-muted-foreground">{p.number}</td>
                <td className="px-4 py-2"><Link href={`/dashboard/proposals/${p.id}`} className="text-primary hover:underline">{p.title}</Link><p className="sm:hidden text-xs text-muted-foreground">{p.deal.client.name}</p></td>
                <td className="hidden sm:table-cell px-4 py-2 text-muted-foreground">{p.deal.name} · {p.deal.client.name}</td>
                <td className="px-4 py-2">{formatCurrency(p.oneTimeTotal)}{p.monthlyTotal ? <p className="sm:hidden text-xs text-muted-foreground">+ {formatCurrency(p.monthlyTotal)}/mo</p> : null}</td>
                <td className="hidden sm:table-cell px-4 py-2">{p.monthlyTotal ? `${formatCurrency(p.monthlyTotal)}/mo` : "—"}</td>
                <td className="px-4 py-2"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLE[p.status]}`}>{p.status.toLowerCase()}{p.status === "SENT" && p.viewedAt ? " · opened" : ""}</span></td>
                <td className="hidden sm:table-cell px-4 py-2 text-muted-foreground">{format(new Date(p.updatedAt), "MMM d")}</td>
              </tr>
            ))}
            {list && shown.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No proposals</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
