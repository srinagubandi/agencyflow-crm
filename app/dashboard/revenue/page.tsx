"use client";
import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Edit2, Check, X } from "lucide-react";
import { toast } from "sonner";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, Legend, CartesianGrid } from "recharts";
import { formatCurrency, compactCurrency } from "@/lib/utils";

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const COLORS = ["#2E6FA3","#60a5fa","#22c55e","#a78bfa","#f59e0b","#f87171"];

export default function RevenuePage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "SALES_REP";
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [entries, setEntries] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [editValues, setEditValues] = useState<Record<string,number>>({});
  const [fillMonth, setFillMonth] = useState(new Date().getMonth()+1);
  const [filling, setFilling] = useState(false);

  const fillRetainers = async () => {
    setFilling(true);
    const r = await fetch("/api/revenue/retainers", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ year, month: fillMonth }) });
    setFilling(false);
    const d = await r.json().catch(()=>null);
    if (!r.ok || !d) { toast.error(d?.error ?? "Could not fill retainers"); return; }
    const parts = [`${d.created.length} client${d.created.length===1?"":"s"} added`];
    if (d.skipped.length) parts.push(`${d.skipped.length} already had revenue`);
    if (!d.created.length && !d.skipped.length) parts.splice(0, 1, "No won deals with a monthly retainer");
    toast.success(`${MONTHS[fillMonth-1]} ${year}: ${parts.join(", ")}`);
    load();
  };

  const load = useCallback(async () => {
    const [e,c] = await Promise.all([fetch(`/api/revenue?year=${year}`).then(r=>r.json()),fetch("/api/clients").then(r=>r.json())]);
    setEntries(Array.isArray(e)?e:[]); setClients(Array.isArray(c)?c:[]);
  }, [year]);
  useEffect(() => { load(); }, [load]);

  const monthlyTotals = MONTHS.map((month,i)=>({
    month,
    // The month's overall figure if one was entered, otherwise what the clients paid (never both added together).
    total: Math.max(
      entries.filter(e=>e.month===i+1&&!e.clientId).reduce((s:number,e:any)=>s+e.amount,0),
      entries.filter(e=>e.month===i+1&&e.clientId).reduce((s:number,e:any)=>s+e.amount,0)
    )
  }));

  const clientNames = Array.from(new Set(entries.filter(e=>e.isRecurring&&e.clientId).map(e=>e.client?.name??"Other")));
  const mrrData = MONTHS.map((month,i)=>{
    const row: Record<string,any> = { month };
    entries.filter(e=>e.month===i+1&&e.isRecurring).forEach((e:any)=>{
      const k = e.client?.name??"Other";
      row[k] = (row[k]??0) + e.amount;
    });
    return row;
  });

  const save = async () => {
    let failed = 0;
    for (const [key,amount] of Object.entries(editValues)) {
      const [m,cId] = key.split("_");
      const r = await fetch("/api/revenue", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ month:Number(m), year, amount, clientId:cId||null, isRecurring:!!cId }) });
      if (!r.ok) failed++;
    }
    setEditValues({}); setEditMode(false); load();
    if (failed) toast.error(`${failed} value(s) could not be saved`); else toast.success("Revenue updated");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold text-foreground">Revenue</h1><p className="text-sm text-muted-foreground mt-0.5">Monthly revenue and MRR by client</p></div>
        <div className="flex items-center gap-2">
          <select className="border border-input rounded-lg px-3 py-1.5 text-sm bg-background text-foreground" value={year} onChange={e=>setYear(Number(e.target.value))}>
            {[currentYear-1,currentYear,currentYear+1].map(y=><option key={y} value={y}>{y}</option>)}
          </select>
          {role==="ADMIN"&&!editMode&&<button onClick={()=>setEditMode(true)} className="flex items-center gap-1.5 h-8 px-3 border border-border rounded-lg text-sm hover:bg-accent transition-colors"><Edit2 className="w-3.5 h-3.5"/>Edit</button>}
          {role==="ADMIN"&&editMode&&<>
            <button onClick={save} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90"><Check className="w-3.5 h-3.5"/>Save</button>
            <button onClick={()=>{setEditMode(false);setEditValues({});}} className="flex items-center gap-1.5 h-8 px-3 border border-border rounded-lg text-sm hover:bg-accent"><X className="w-3.5 h-3.5"/>Cancel</button>
          </>}
        </div>
      </div>
      {role==="ADMIN" && (
        <div className="bg-card border border-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1">
            <p className="text-sm font-semibold text-foreground">Fill from retainers</p>
            <p className="text-xs text-muted-foreground">Adds each client&apos;s monthly retainer from won deals for the month. Months you&apos;ve already entered aren&apos;t touched. Partner commissions on recurring revenue follow automatically.</p>
          </div>
          <select aria-label="Month to fill" className="border border-input rounded-lg px-3 py-1.5 text-sm bg-background" value={fillMonth} onChange={e=>setFillMonth(Number(e.target.value))}>
            {MONTHS.map((m,i)=><option key={m} value={i+1}>{m} {year}</option>)}
          </select>
          <button onClick={fillRetainers} disabled={filling} className="h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-50">{filling?"Filling…":"Fill"}</button>
        </div>
      )}
      <div className="bg-card border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-foreground mb-4">Monthly Revenue — {year}</h2>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={monthlyTotals} margin={{left:8,right:8}}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/>
            <XAxis dataKey="month" tick={{fontSize:11}}/>
            <YAxis tickFormatter={compactCurrency} tick={{fontSize:11}}/>
            <Tooltip formatter={(v:number)=>formatCurrency(v)}/>
            <Bar dataKey="total" fill="#2E6FA3" radius={[4,4,0,0]} name="Revenue"/>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="bg-card border border-border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-foreground mb-4">MRR by Client — {year}</h2>
        {clientNames.length===0 ? <div className="py-12 text-center text-muted-foreground text-sm">No MRR data yet.{role==="ADMIN"?" Use Edit mode to add entries.":""}</div> : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={mrrData} margin={{left:8,right:8}}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/>
              <XAxis dataKey="month" tick={{fontSize:11}}/>
              <YAxis tickFormatter={compactCurrency} tick={{fontSize:11}}/>
              <Tooltip formatter={(v:number)=>formatCurrency(v)}/>
              <Legend/>
              {clientNames.map((name,i)=><Line key={name} type="monotone" dataKey={name} stroke={COLORS[i%COLORS.length]} strokeWidth={2} dot={false}/>)}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      {editMode&&role==="ADMIN"&&(
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="p-4 border-b border-border"><p className="text-sm font-semibold text-foreground">Edit Monthly Revenue</p><p className="text-xs text-muted-foreground mt-0.5">Enter each client&apos;s revenue for MRR and partner commissions. Total is only needed for revenue not tied to a client; the chart shows whichever is larger.</p></div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50"><tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Month</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Total Revenue ($)</th>
                {clients.slice(0,4).map((c:any)=><th key={c.id} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">MRR: {c.name}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-border">
                {MONTHS.map((month,i)=>{
                  const m=i+1;
                  const ex=entries.find(e=>e.month===m&&!e.clientId);
                  return (
                    <tr key={month} className="hover:bg-muted/30">
                      <td className="px-4 py-2 font-medium text-foreground">{month}</td>
                      <td className="px-4 py-2"><input type="number" min="0" className="w-28 border border-input rounded px-2 py-1 text-sm bg-background" defaultValue={ex?.amount??0} onChange={e=>setEditValues(v=>({...v,[`${m}_`]:Number(e.target.value)}))} /></td>
                      {clients.slice(0,4).map((c:any)=>{
                        const me=entries.find(e=>e.month===m&&e.clientId===c.id&&e.isRecurring);
                        return <td key={c.id} className="px-4 py-2"><input type="number" min="0" className="w-28 border border-input rounded px-2 py-1 text-sm bg-background" defaultValue={me?.amount??0} onChange={e=>setEditValues(v=>({...v,[`${m}_${c.id}`]:Number(e.target.value)}))} /></td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

