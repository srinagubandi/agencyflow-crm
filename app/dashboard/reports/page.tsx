"use client";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { formatCurrency } from "@/lib/utils";
import { useCrmConfig } from "@/lib/useCrmConfig";

const today = () => new Date().toISOString().slice(0, 10);
const yearStart = () => `${new Date().getFullYear()}-01-01`;
const pctText = (v: number | null) => (v === null ? "—" : `${v}%`);

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4" data-testid="kpi">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-bold text-foreground mt-1">{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  );
}

export default function ReportsPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "";
  const { stages, stageLabel } = useCrmConfig();
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(today());
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    const r = await fetch(`/api/reports?from=${from}&to=${to}`);
    const d = await r.json().catch(() => null);
    if (!r.ok) { setError(d?.error ?? "Could not load reports"); return; }
    setData(d);
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const s = data?.summary;
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Reports</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{role === "ADMIN" ? "Whole team" : "Your deals"}. Won and lost count by the day they closed; pipeline and forecast are open deals today.</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <label className="flex items-center gap-1">From <input type="date" aria-label="From" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="border border-input rounded-lg px-2 h-8 bg-background" /></label>
          <label className="flex items-center gap-1">To <input type="date" aria-label="To" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} className="border border-input rounded-lg px-2 h-8 bg-background" /></label>
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {s && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Win rate" value={pctText(s.winRate)} hint={`${s.won} won · ${s.lost} lost`} />
            <Kpi label="Won value" value={formatCurrency(s.wonValue)} hint={s.avgDealSize !== null ? `Avg ${formatCurrency(s.avgDealSize)}` : undefined} />
            <Kpi label="Avg days to win" value={s.avgDaysToWin === null ? "—" : String(s.avgDaysToWin)} />
            <Kpi label="Weighted pipeline" value={formatCurrency(s.weightedPipeline)} hint={`${s.openCount} open · ${formatCurrency(s.openValue)}`} />
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <div className="bg-card border border-border rounded-xl p-5">
              <h2 className="text-sm font-semibold text-foreground mb-4">Open pipeline by stage</h2>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.pipelineByStage.filter((p: any) => p.count > 0 || !stages.find((x) => x.stage === p.stage)?.hidden).map((p: any) => ({ ...p, stage: stageLabel(p.stage) }))} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => formatCurrency(v)} />
                  <Legend />
                  <Bar dataKey="value" name="Value" fill="#93c5fd" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="weighted" name="Weighted" fill="#2E6FA3" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="bg-card border border-border rounded-xl p-5">
              <h2 className="text-sm font-semibold text-foreground mb-4">Forecast by expected close</h2>
              <table className="w-full text-sm" data-testid="forecast">
                <thead><tr className="text-xs text-muted-foreground"><th className="text-left py-1">Month</th><th className="text-right py-1">Deals</th><th className="text-right py-1">Value</th><th className="text-right py-1">Weighted</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {data.forecast.map((f: any) => (
                    <tr key={f.label} className={f.count === 0 ? "text-muted-foreground" : ""}>
                      <td className="py-1.5">{f.label}</td><td className="text-right">{f.count}</td><td className="text-right">{formatCurrency(f.value)}</td><td className="text-right font-medium">{formatCurrency(f.weighted)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {data.byRep && (
            <div className="bg-card border border-border rounded-xl overflow-x-auto">
              <h2 className="text-sm font-semibold text-foreground p-5 pb-2">By sales rep</h2>
              <table className="w-full text-sm" data-testid="by-rep">
                <thead className="bg-muted/50"><tr>{["Rep", "Open", "Open value", "Weighted", "Won", "Won value", "Lost", "Win rate"].map((h) => <th key={h} className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-border">
                  {data.byRep.map((r: any) => (
                    <tr key={r.repId}><td className="px-4 py-2 font-medium">{r.name}</td><td className="px-4 py-2">{r.openCount}</td><td className="px-4 py-2">{formatCurrency(r.openValue)}</td><td className="px-4 py-2">{formatCurrency(r.weighted)}</td><td className="px-4 py-2">{r.won}</td><td className="px-4 py-2">{formatCurrency(r.wonValue)}</td><td className="px-4 py-2">{r.lost}</td><td className="px-4 py-2">{pctText(r.winRate)}</td></tr>
                  ))}
                  {data.byRep.length === 0 && <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">No deals yet</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {data.byPartner && (
            <div className="bg-card border border-border rounded-xl overflow-x-auto">
              <h2 className="text-sm font-semibold text-foreground p-5 pb-2">By referral partner</h2>
              <table className="w-full text-sm" data-testid="by-partner">
                <thead className="bg-muted/50"><tr>{["Partner", "Leads", "Accepted", "Declined", "Accept rate", "Deals won", "Won value", "Commission pending", "Approved", "Paid"].map((h) => <th key={h} className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-border">
                  {data.byPartner.map((p: any) => (
                    <tr key={p.partnerId}><td className="px-4 py-2 font-medium">{p.name}</td><td className="px-4 py-2">{p.leads}</td><td className="px-4 py-2">{p.accepted}</td><td className="px-4 py-2">{p.declined}</td><td className="px-4 py-2">{pctText(p.acceptRate)}</td><td className="px-4 py-2">{p.dealsWon}</td><td className="px-4 py-2">{formatCurrency(p.wonValue)}</td><td className="px-4 py-2">{formatCurrency(p.commissionPending)}</td><td className="px-4 py-2">{formatCurrency(p.commissionApproved)}</td><td className="px-4 py-2">{formatCurrency(p.commissionPaid)}</td></tr>
                  ))}
                  {data.byPartner.length === 0 && <tr><td colSpan={10} className="px-4 py-6 text-center text-muted-foreground">No partners yet</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
