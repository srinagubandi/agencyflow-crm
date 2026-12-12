"use client";
import { useEffect, useState, useCallback } from "react";
import { Plus, X, Phone, Mail } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/utils";

function PartnerModal({ partner, onClose, onSaved }: any) {
  const [form, setForm] = useState({ name:partner?.name??"", email:partner?.email??"", phone:partner?.phone??"", commissionType:partner?.commissionType??"PERCENTAGE", commissionRate:partner?.commissionRate??10, commissionTrigger:partner?.commissionTrigger??"RECURRING", recurringMonths:partner?partner.recurringMonths??"":12 });
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const r = await fetch(partner?`/api/partners/${partner.id}`:"/api/partners", { method:partner?"PUT":"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({...form,commissionRate:Number(form.commissionRate)}) });
    setSaving(false);
    if (r.ok) { toast.success(partner?"Partner updated":"Partner created"); onSaved(); onClose(); } else toast.error((await r.json().catch(()=>null))?.issues?.[0]?.message ?? "Failed");
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-semibold">{partner?"Edit Partner":"New Partner"}</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent"><X className="w-4 h-4"/></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3">
          <div><label className="text-xs font-medium text-muted-foreground">Name *</label><input required className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))}/></div>
          <div><label className="text-xs font-medium text-muted-foreground">Email</label><input type="email" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))}/></div>
          <div><label className="text-xs font-medium text-muted-foreground">Phone</label><input type="tel" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.phone} onChange={e=>setForm(f=>({...f,phone:e.target.value}))}/></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-muted-foreground">Commission Type</label>
              <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.commissionType} onChange={e=>{const t=e.target.value; setForm(f=>({...f,commissionType:t, ...(!partner && t==="FIXED" && f.commissionTrigger==="RECURRING" ? {commissionTrigger:"DEAL_WON"} : {})}));}}>
                <option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed</option></select></div>
            <div><label className="text-xs font-medium text-muted-foreground">Rate {form.commissionType==="PERCENTAGE"?"(%)":"($)"}</label>
              <input type="number" min="0" step="0.01" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.commissionRate} onChange={e=>setForm(f=>({...f,commissionRate:e.target.value}))}/></div>
          </div>
          <div><label className="text-xs font-medium text-muted-foreground">Commission earned</label>
            <select aria-label="Commission earned" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.commissionTrigger} onChange={e=>setForm(f=>({...f,commissionTrigger:e.target.value}))}>
              <option value="RECURRING">Every month, on the client's payments (default)</option>
              <option value="DEAL_WON">When a referred deal is won (rate applies to the deal value)</option>
              <option value="LEAD_ACCEPTED">When a lead is accepted (flat fee)</option>
            </select></div>
          {form.commissionTrigger==="RECURRING" && <div><label className="text-xs font-medium text-muted-foreground">For how many months (blank = no limit)</label>
            <input aria-label="Months" type="number" min="1" max="120" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.recurringMonths} onChange={e=>setForm(f=>({...f,recurringMonths:e.target.value}))}/></div>}
          {form.commissionTrigger==="RECURRING" && form.commissionType==="FIXED" && <p className="text-xs text-amber-600">This pays the flat fee every month the client pays you, not once.</p>}
          {form.commissionTrigger==="LEAD_ACCEPTED" && form.commissionType==="PERCENTAGE" && <p className="text-xs text-amber-600">A lead has no value yet when it's accepted, so set the type to Fixed and enter the fee.</p>}
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border hover:bg-accent">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold hover:bg-primary/90 disabled:opacity-50">{saving?"Saving...":partner?"Update":"Create"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function PartnersPage() {
  const [partners, setPartners] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editPartner, setEditPartner] = useState<any>(null);
  const load = useCallback(() => fetch("/api/partners").then(r=>r.json()).then(d=>setPartners(Array.isArray(d)?d:[])), []);
  useEffect(() => { load(); }, [load]);
  const del = async (id: string) => {
    if (!confirm("Delete partner?")) return;
    const r = await fetch(`/api/partners/${id}`, { method:"DELETE" });
    if (r.ok) toast.success("Partner deleted"); else toast.error("Delete failed");
    load();
  };
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold text-foreground">Partners</h1><p className="text-sm text-muted-foreground mt-0.5">Manage referral partners and commission rates</p></div>
        <button onClick={()=>{setEditPartner(null);setShowModal(true);}} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 active:scale-[0.98] transition-all"><Plus className="w-4 h-4"/>New Partner</button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {partners.map(p=>(
          <div key={p.id} className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-start justify-between">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm">{p.name[0]}</div>
              <div className="flex gap-2"><button onClick={()=>{setEditPartner(p);setShowModal(true);}} className="text-xs text-primary hover:underline">Edit</button><button onClick={()=>del(p.id)} className="text-xs text-destructive hover:underline">Delete</button></div>
            </div>
            <p className="font-semibold text-foreground mt-2">{p.name}</p>
            {p.email&&<p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><Mail className="w-3 h-3"/>{p.email}</p>}
            {p.phone&&<p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5"><Phone className="w-3 h-3"/>{p.phone}</p>}
            <div className="mt-3 flex items-center gap-2">
              <span className="text-sm font-bold text-foreground" data-testid="partner-rate">
                {p.commissionType==="PERCENTAGE"?`${p.commissionRate}%`:formatCurrency(p.commissionRate)}
              </span>
              <span className="text-xs text-muted-foreground">{p.commissionTrigger==="RECURRING"?`monthly${p.recurringMonths?` × ${p.recurringMonths}`:""}`:p.commissionTrigger==="LEAD_ACCEPTED"?"per accepted lead":"per won deal"}</span>
            </div>
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">{p.userId?"Has a login":"No login yet (invite from Team)"}</span>
              <a href={`/api/commissions/statement?partnerId=${p.id}`} className="text-primary hover:underline">Statement (CSV)</a>
            </div>
          </div>
        ))}
        {partners.length===0&&<div className="col-span-3 py-16 text-center text-muted-foreground">No partners yet</div>}
      </div>
      {showModal&&<PartnerModal partner={editPartner} onClose={()=>{setShowModal(false);setEditPartner(null);}} onSaved={load}/>}
    </div>
  );
}
