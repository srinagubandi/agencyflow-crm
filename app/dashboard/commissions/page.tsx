"use client";
import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Plus, X, Clock, CheckCircle, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { formatCurrency } from "@/lib/utils";

const STATUS_STYLES: Record<string,string> = {
  Pending:"bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  Approved:"bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  Paid:"bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
};

function CommissionModal({ commission, deals, partners, onClose, onSaved }: any) {
  const [form, setForm] = useState({ dealId:commission?.dealId??(deals[0]?.id??""), partnerId:commission?.partnerId??(partners[0]?.id??""), amount:commission?.amount??0, status:commission?.status??"Pending", payoutDate:commission?.payoutDate?format(new Date(commission.payoutDate),"yyyy-MM-dd"):"", notes:commission?.notes??"" });
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const r = await fetch(commission?`/api/commissions/${commission.id}`:"/api/commissions", { method:commission?"PUT":"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(form) });
    setSaving(false);
    if (r.ok) { toast.success(commission?"Updated":"Created"); onSaved(); onClose(); } else toast.error("Failed");
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-semibold">{commission?"Edit Commission":"New Commission"}</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent"><X className="w-4 h-4"/></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3">
          <div><label className="text-xs font-medium text-muted-foreground">Deal</label>
            <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.dealId} onChange={e=>setForm(f=>({...f,dealId:e.target.value}))}>
              {deals.map((d:any)=><option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
          <div><label className="text-xs font-medium text-muted-foreground">Partner</label>
            <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.partnerId} onChange={e=>setForm(f=>({...f,partnerId:e.target.value}))}>
              {partners.map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-muted-foreground">Amount ($)</label><input type="number" min="0" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.amount} onChange={e=>setForm(f=>({...f,amount:e.target.value}))}/></div>
            <div><label className="text-xs font-medium text-muted-foreground">Status</label>
              <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.status} onChange={e=>setForm(f=>({...f,status:e.target.value}))}>
                <option value="Pending">Pending</option><option value="Approved">Approved</option><option value="Paid">Paid</option></select></div>
          </div>
          <div><label className="text-xs font-medium text-muted-foreground">Payout Date</label><input type="date" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.payoutDate} onChange={e=>setForm(f=>({...f,payoutDate:e.target.value}))}/></div>
          <div><label className="text-xs font-medium text-muted-foreground">Notes</label><textarea rows={2} className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring resize-none" value={form.notes} onChange={e=>setForm(f=>({...f,notes:e.target.value}))}/></div>
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border hover:bg-accent">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold hover:bg-primary/90 disabled:opacity-50">{saving?"Saving...":commission?"Update":"Create"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CommissionsPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "SALES_REP";
  const [comms, setComms] = useState<any[]>([]);
  const [deals, setDeals] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [filter, setFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [editComm, setEditComm] = useState<any>(null);
  const load = useCallback(async () => {
    const [c,d,p] = await Promise.all([fetch("/api/commissions").then(r=>r.json()),fetch("/api/deals").then(r=>r.json()),fetch("/api/partners").then(r=>r.json())]);
    setComms(Array.isArray(c)?c:[]); setDeals(Array.isArray(d)?d:[]); setPartners(Array.isArray(p)?p:[]);
  }, []);
  useEffect(() => { load(); }, [load]);
  const updateStatus = async (id: string, status: string) => {
    const r = await fetch(`/api/commissions/${id}`, { method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({status}) });
    if (r.ok) toast.success(`Marked ${status}`); else toast.error("Only admins can change commission status");
    load();
  };
  const del = async (id: string) => {
    if (!confirm("Delete commission?")) return;
    const r = await fetch(`/api/commissions/${id}`, { method:"DELETE" });
    if (r.ok) toast.success("Deleted"); else toast.error("Delete failed");
    load();
  };
  const filtered = filter==="all" ? comms : comms.filter(c=>c.status===filter);
  const totals = { Pending:comms.filter(c=>c.status==="Pending").reduce((s:number,c:any)=>s+c.amount,0), Approved:comms.filter(c=>c.status==="Approved").reduce((s:number,c:any)=>s+c.amount,0), Paid:comms.filter(c=>c.status==="Paid").reduce((s:number,c:any)=>s+c.amount,0) };
  const Actions = ({ c }: { c: any }) => (
    <div className="flex gap-3">
      {c.status==="Pending"&&<button onClick={()=>updateStatus(c.id,"Approved")} className="text-xs text-blue-600 hover:underline">Approve</button>}
      {c.status==="Approved"&&<button onClick={()=>updateStatus(c.id,"Paid")} className="text-xs text-green-600 hover:underline">Mark Paid</button>}
      <button onClick={()=>{setEditComm(c);setShowModal(true);}} className="text-xs text-primary hover:underline">Edit</button>
      <button onClick={()=>del(c.id)} className="text-xs text-destructive hover:underline">Delete</button>
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div><h1 className="text-2xl font-bold text-foreground">Commissions</h1><p className="text-sm text-muted-foreground mt-0.5">Track partner commission payouts</p></div>
        {role==="PARTNER"&&<a href="/api/commissions/statement" className="flex items-center h-8 px-3 border border-border rounded-lg text-sm font-medium hover:bg-accent">Download statement</a>}
        {role!=="PARTNER"&&<button onClick={()=>{setEditComm(null);setShowModal(true);}} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 active:scale-[0.98] transition-all"><Plus className="w-4 h-4"/>New Commission</button>}
      </div>
      <div className="grid grid-cols-3 gap-4">
        {([["Pending",totals.Pending,Clock,"#f59e0b"],["Approved",totals.Approved,CheckCircle,"#60a5fa"],["Paid",totals.Paid,CreditCard,"#22c55e"]] as const).map(([label,val,Icon,color])=>(
          <div key={label} className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 cursor-pointer hover:border-primary/50 transition-colors" onClick={()=>setFilter(f=>f===label?"all":label)}>
            <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{backgroundColor:`${color}20`}}><Icon className="w-4 h-4" style={{color}}/></div>
            <div><p className="text-xs text-muted-foreground">{label}</p><p className="text-lg font-bold text-foreground">{formatCurrency(val)}</p></div>
          </div>
        ))}
      </div>
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {/* Phones: one card per commission, so amount and status are always visible. */}
        <ul className="sm:hidden divide-y divide-border">
          {filtered.map((c:any)=>(
            <li key={c.id} className="p-4 space-y-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="font-medium text-foreground truncate">{c.deal?.name??"-"}</p>
                  {role!=="PARTNER"&&<p className="text-xs text-muted-foreground">{c.partner?.name}</p>}</div>
                <div className="text-right shrink-0"><p className="font-semibold">{formatCurrency(c.amount)}</p><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLES[c.status]}`}>{c.status}</span></div>
              </div>
              {c.notes&&<p className="text-xs text-muted-foreground">{c.notes}</p>}
              {c.payoutDate&&<p className="text-xs text-muted-foreground">Paid {format(new Date(c.payoutDate),"MMM d, yyyy")}</p>}
              {role==="ADMIN"&&<Actions c={c}/>}
            </li>
          ))}
        </ul>
        <table className="hidden sm:table w-full text-sm">
          <thead className="bg-muted/50"><tr>{[...(role!=="PARTNER"?["Partner"]:[]),"Deal","Amount","Status","Payout Date",""].map(h=><th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {filtered.map((c:any)=>(
              <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                {role!=="PARTNER"&&<td className="px-4 py-3 font-medium text-foreground">{c.partner?.name??"-"}</td>}
                <td className="px-4 py-3 text-muted-foreground"><p>{c.deal?.name??"-"}</p>{c.notes&&<p className="text-xs">{c.notes}</p>}</td>
                <td className="px-4 py-3 font-semibold text-foreground">{formatCurrency(c.amount)}</td>
                <td className="px-4 py-3"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLES[c.status]}`}>{c.status}</span></td>
                <td className="px-4 py-3 text-muted-foreground">{c.payoutDate?format(new Date(c.payoutDate),"MMM d, yyyy"):"-"}</td>
                <td className="px-4 py-3">{role==="ADMIN"&&<Actions c={c}/>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length===0&&<div className="py-12 text-center text-muted-foreground text-sm">No commissions found</div>}
      </div>
      {showModal&&<CommissionModal commission={editComm} deals={deals} partners={partners} onClose={()=>{setShowModal(false);setEditComm(null);}} onSaved={load}/>}
    </div>
  );
}
