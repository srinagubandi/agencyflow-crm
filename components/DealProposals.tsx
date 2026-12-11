"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { STATUS_STYLE } from "@/components/ProposalDocument";

/** Proposals on one deal, with a button to start a new one. */
export default function DealProposals({ dealId, dealName }: { dealId: string; dealName: string }) {
  const router = useRouter();
  const [list, setList] = useState<any[]>([]);
  useEffect(() => { fetch(`/api/proposals?dealId=${dealId}`).then((r) => r.json()).then((d) => setList(Array.isArray(d) ? d : [])); }, [dealId]);
  const create = async () => {
    const r = await fetch("/api/proposals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId, title: `Proposal for ${dealName}`.slice(0, 200), items: [] }) });
    if (!r.ok) return toast.error("Could not start a proposal");
    router.push(`/dashboard/proposals/${(await r.json()).id}`);
  };
  return (
    <div className="bg-card border border-border rounded-xl p-5" data-testid="deal-proposals">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-semibold text-foreground">Proposals</h2>
        <button onClick={create} className="text-xs text-primary hover:underline flex items-center gap-1"><Plus className="w-3 h-3" />New proposal</button>
      </div>
      {list.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
      <ul className="space-y-2">
        {list.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
            <Link href={`/dashboard/proposals/${p.id}`} className="text-primary hover:underline truncate">#{p.number} {p.title}</Link>
            <span className="shrink-0 flex items-center gap-2">
              <span className="text-muted-foreground text-xs">{formatCurrency(p.oneTimeTotal)}{p.monthlyTotal ? ` + ${formatCurrency(p.monthlyTotal)}/mo` : ""}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STATUS_STYLE[p.status]}`}>{p.status.toLowerCase()}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
