"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { DollarSign, TrendingUp, FileBarChart, Trophy, AlertCircle, Send, Clock, Wallet } from "lucide-react";
import Link from "next/link";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, CartesianGrid } from "recharts";
import { formatCurrency } from "@/lib/utils";

const STAGE_COLORS: Record<string, string> = {
  LEAD:"#94a3b8",QUALIFIED:"#60a5fa",PROPOSAL:"#f59e0b",NEGOTIATION:"#a78bfa",WON:"#22c55e",LOST:"#f87171"
};

function KpiCard({ label, value, icon: Icon, color }: { label: string; value: string|number; icon: React.ElementType; color: string }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 flex items-start gap-4">
      <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor:`${color}20` }}>
        <Icon className="w-5 h-5" style={{ color }} />
      </div>
      <div>
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
        <p className="text-2xl font-bold text-foreground mt-0.5">{value}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "";
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard").then(r => r.json()).then(d => { setData(d); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-48 bg-muted rounded" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">{[1,2,3,4].map(i=><div key={i} className="h-24 bg-muted rounded-xl"/>)}</div>
    </div>
  );

  if (role === "PARTNER" && data?.partnerSummary) {
    const p = data.partnerSummary;
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div><h1 className="text-2xl font-bold text-foreground">Welcome back</h1><p className="text-sm text-muted-foreground mt-1">Your referrals and commissions</p></div>
          <Link href="/dashboard/leads" className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium flex items-center">Submit a lead</Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <KpiCard label="Leads sent" value={p.leadsSent} icon={Send} color="#60a5fa" />
          <KpiCard label="In progress" value={p.leadsOpen} icon={Clock} color="#f59e0b" />
          <KpiCard label="Won" value={p.leadsWon} icon={Trophy} color="#22c55e" />
          <KpiCard label="Owed to you" value={formatCurrency(p.owed)} icon={Wallet} color="#a78bfa" />
          <KpiCard label="Paid to date" value={formatCurrency(p.paid)} icon={DollarSign} color="#2E6FA3" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Overview of your sales performance</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Revenue" value={formatCurrency(data?.totalRevenue??0)} icon={DollarSign} color="#2E6FA3" />
        <KpiCard label="Total Deals" value={data?.totalDeals??0} icon={FileBarChart} color="#60a5fa" />
        <KpiCard label="Won Deals" value={data?.wonDeals??0} icon={Trophy} color="#22c55e" />
        <KpiCard label="Weighted Pipeline" value={formatCurrency(data?.weightedPipeline??0)} icon={TrendingUp} color="#a78bfa" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4">Pipeline by Stage</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data?.pipeline??[]} layout="vertical" margin={{left:16,right:16}}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="stage" width={90} tick={{fontSize:12}} />
              <Tooltip formatter={(v:number)=>formatCurrency(v)} />
              <Bar dataKey="value" radius={[0,4,4,0]}>
                {(data?.pipeline??[]).map((p:any)=><Cell key={p.stage} fill={STAGE_COLORS[p.stage]??"#94a3b8"}/>)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        {role==="ADMIN" && (
          <div className="bg-card border border-border rounded-xl p-5">
            <h2 className="text-sm font-semibold text-foreground mb-4">Sales Rep Leaderboard</h2>
            {(data?.topReps??[]).length===0 ? (
              <div className="flex flex-col items-center justify-center h-40 text-muted-foreground gap-2"><AlertCircle className="w-8 h-8"/><p className="text-sm">No won deals yet</p></div>
            ) : (
              <div className="space-y-3">
                {(data?.topReps??[]).map((rep:any,i:number)=>(
                  <div key={rep.name} className="flex items-center gap-3">
                    <span className="w-5 text-xs font-bold text-muted-foreground">{i+1}</span>
                    <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center text-primary text-xs font-bold">{rep.name[0]}</div>
                    <span className="flex-1 text-sm font-medium text-foreground">{rep.name}</span>
                    <span className="text-sm font-semibold text-primary">{formatCurrency(rep.value)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {role==="ADMIN" && (data?.commissionSummary??[]).length>0 && (
        <div className="bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4">Commission Summary</h2>
          <div className="grid grid-cols-3 gap-4">
            {(data?.commissionSummary??[]).map((c:any)=>(
              <div key={c.status} className="text-center p-4 bg-muted/50 rounded-lg">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">{c.status}</p>
                <p className="text-xl font-bold text-foreground mt-1">{formatCurrency(c.total)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

