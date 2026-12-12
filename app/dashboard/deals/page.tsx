"use client";
import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Plus, LayoutGrid, List, Search, X, Calendar, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { formatCurrency, DEAL_STAGES, type DealStage, STAGE_PROBABILITY } from "@/lib/utils";

const STAGE_COLORS: Record<DealStage,string> = {
  LEAD:"bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  QUALIFIED:"bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  PROPOSAL:"bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  NEGOTIATION:"bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
  WON:"bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
  LOST:"bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};
const STAGE_BORDER: Record<DealStage,string> = {
  LEAD:"border-t-slate-400",QUALIFIED:"border-t-blue-400",PROPOSAL:"border-t-amber-400",
  NEGOTIATION:"border-t-purple-400",WON:"border-t-green-500",LOST:"border-t-red-400"
};

function ActivityPanel({ dealId, userId }: { dealId: string; userId: string }) {
  const [acts, setActs] = useState<any[]>([]);
  const [type, setType] = useState("NOTE");
  const [notes, setNotes] = useState("");
  const load = useCallback(() => fetch(`/api/deals/${dealId}`).then(r=>r.json()).then(d=>setActs(d?.activities??[])), [dealId]);
  useEffect(() => { load(); }, [load]);
  const log = async () => {
    if (!notes.trim()) return;
    const r = await fetch("/api/activities", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ dealId, type, notes }) });
    if (!r.ok) { toast.error("Could not log activity"); return; }
    setNotes(""); load();
    toast.success("Activity logged");
  };
  const ICONS: Record<string,string> = { CALL:"📞", EMAIL:"✉️", MEETING:"🤝", NOTE:"📝" };
  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Activity Log</p>
      <div className="flex gap-1.5">
        <select className="border border-input rounded px-2 py-1 text-xs bg-background text-foreground" value={type} onChange={e=>setType(e.target.value)}>
          {["CALL","EMAIL","MEETING","NOTE"].map(t=><option key={t} value={t}>{t}</option>)}
        </select>
        <input className="flex-1 border border-input rounded px-2 py-1 text-xs bg-background text-foreground" placeholder="Add note..." value={notes} onChange={e=>setNotes(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")log();}} />
        <button onClick={log} className="px-2 py-1 bg-primary text-white rounded text-xs font-medium hover:bg-primary/90">Log</button>
      </div>
      <div className="space-y-1.5 max-h-40 overflow-y-auto">
        {acts.map((a:any)=>(
          <div key={a.id} className="flex gap-2 text-xs">
            <span className="shrink-0">{ICONS[a.type]}</span>
            <div><p className="text-foreground">{a.notes}</p><p className="text-muted-foreground">{a.user?.name} · {format(new Date(a.createdAt),"MMM d, h:mm a")}</p></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DealModal({ deal, clients, users, partners, role, userId, onClose, onSaved }: any) {
  const [form, setForm] = useState({
    name: deal?.name??"", value: deal?.value??0, stage: deal?.stage??"LEAD",
    closeDate: deal?.closeDate ? format(new Date(deal.closeDate),"yyyy-MM-dd") : "",
    notes: deal?.notes??"", clientId: deal?.clientId??(clients[0]?.id??""),
    salesRepId: deal?.salesRepId??userId, partnerId: deal?.partnerId??""
  });
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const url = deal ? `/api/deals/${deal.id}` : "/api/deals";
    const method = deal ? "PUT" : "POST";
    const r = await fetch(url, { method, headers:{"Content-Type":"application/json"}, body:JSON.stringify({...form, partnerId: form.partnerId||null}) });
    setSaving(false);
    if (r.ok) { toast.success(deal?"Deal updated":"Deal created"); onSaved(); onClose(); }
    else toast.error("Failed to save deal");
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card">
          <h2 className="text-base font-semibold">{deal?"Edit Deal":"New Deal"}</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent"><X className="w-4 h-4"/></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3">
          <div><label className="text-xs font-medium text-muted-foreground">Deal Name *</label>
            <input required className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-muted-foreground">Value ($)</label>
              <input type="number" min="0" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.value} onChange={e=>setForm(f=>({...f,value:e.target.value}))} /></div>
            <div><label className="text-xs font-medium text-muted-foreground">Stage</label>
              <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.stage} onChange={e=>setForm(f=>({...f,stage:e.target.value}))}>
                {DEAL_STAGES.map(s=><option key={s} value={s}>{s}</option>)}</select></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-muted-foreground">Client *</label>
              <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.clientId} onChange={e=>setForm(f=>({...f,clientId:e.target.value}))}>
                {clients.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="text-xs font-medium text-muted-foreground">Close Date</label>
              <input type="date" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.closeDate} onChange={e=>setForm(f=>({...f,closeDate:e.target.value}))} /></div>
          </div>
          {role==="ADMIN" && <div><label className="text-xs font-medium text-muted-foreground">Sales Rep</label>
            <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.salesRepId} onChange={e=>setForm(f=>({...f,salesRepId:e.target.value}))}>
              {users.map((u:any)=><option key={u.id} value={u.id}>{u.name}</option>)}</select></div>}
          <div><label className="text-xs font-medium text-muted-foreground">Partner (optional)</label>
            <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.partnerId} onChange={e=>setForm(f=>({...f,partnerId:e.target.value}))}>
              <option value="">None</option>{partners.map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label className="text-xs font-medium text-muted-foreground">Notes</label>
            <textarea rows={3} className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring resize-none" value={form.notes} onChange={e=>setForm(f=>({...f,notes:e.target.value}))} /></div>
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border hover:bg-accent">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold hover:bg-primary/90 disabled:opacity-50">{saving?"Saving...":deal?"Update":"Create"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function DealsPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "SALES_REP";
  const userId = (session?.user as any)?.id ?? "";
  const [deals, setDeals] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [view, setView] = useState<"kanban"|"list">("kanban");
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editDeal, setEditDeal] = useState<any>(null);
  const [expandedDeal, setExpandedDeal] = useState<string|null>(null);

  const load = useCallback(async () => {
    // Partners only need their deals; the staff lists are for the edit form.
    const staff = role !== "PARTNER";
    const [d,c,u,p] = await Promise.all([
      fetch("/api/deals").then(r=>r.json()),
      staff ? fetch("/api/clients").then(r=>r.json()) : [],
      staff ? fetch("/api/users").then(r=>r.json()) : [],
      staff ? fetch("/api/partners").then(r=>r.json()) : [],
    ]);
    setDeals(Array.isArray(d)?d:[]); setClients(Array.isArray(c)?c:[]);
    setUsers(Array.isArray(u)?u:[]); setPartners(Array.isArray(p)?p:[]);
  }, [role]);
  useEffect(() => { load(); }, [load]);

  const filtered = deals.filter(d => !search || d.name.toLowerCase().includes(search.toLowerCase()));
  const weighted = filtered.filter(d=>d.stage!=="WON"&&d.stage!=="LOST").reduce((s,d)=>s+d.value*(d.probability/100),0);

  const handleDrop = async (e: React.DragEvent, stage: DealStage) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("dealId");
    if (!id) return;
    const r = await fetch(`/api/deals/${id}`, { method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({stage}) });
    if (!r.ok) toast.error("Could not move deal");
    load();
  };

  const deleteDeal = async (id: string) => {
    if (!confirm("Delete this deal?")) return;
    const r = await fetch(`/api/deals/${id}`, { method:"DELETE" });
    if (r.ok) toast.success("Deal deleted"); else toast.error("Delete failed");
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Deals</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Weighted pipeline: <span className="font-semibold text-foreground">{formatCurrency(weighted)}</span></p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground"/>
            <input placeholder="Search deals..." value={search} onChange={e=>setSearch(e.target.value)}
              className="pl-8 pr-3 h-8 border border-input rounded-lg text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring w-44"/>
          </div>
          <div className="flex border border-border rounded-lg overflow-hidden">
            <button onClick={()=>setView("kanban")} className={`p-1.5 ${view==="kanban"?"bg-primary text-white":"hover:bg-accent"}`}><LayoutGrid className="w-4 h-4"/></button>
            <button onClick={()=>setView("list")} className={`p-1.5 ${view==="list"?"bg-primary text-white":"hover:bg-accent"}`}><List className="w-4 h-4"/></button>
          </div>
          {role!=="PARTNER" && (
            <button onClick={()=>{setEditDeal(null);setShowModal(true);}} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 active:scale-[0.98] transition-all">
              <Plus className="w-4 h-4"/>New Deal
            </button>
          )}
        </div>
      </div>

      {view==="kanban" ? (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {DEAL_STAGES.map(stage => {
            const sd = filtered.filter(d=>d.stage===stage);
            return (
              <div key={stage} className={`flex-shrink-0 w-64 bg-muted/40 rounded-xl border-t-2 ${STAGE_BORDER[stage]}`}
                onDragOver={e=>e.preventDefault()} onDrop={e=>handleDrop(e,stage)}>
                <div className="p-3 flex items-center justify-between">
                  <div><p className="text-xs font-semibold text-foreground">{stage}</p>
                    <p className="text-xs text-muted-foreground">{sd.length} · {formatCurrency(sd.reduce((s,d)=>s+d.value,0))}</p></div>
                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-background border border-border text-muted-foreground">{STAGE_PROBABILITY[stage]}%</span>
                </div>
                <div className="p-2 space-y-2 min-h-[80px]">
                  {sd.map(d=>(
                    <div key={d.id} className="bg-card border border-border rounded-lg p-3 shadow-sm cursor-grab active:cursor-grabbing"
                      draggable={role!=="PARTNER"} onDragStart={e=>e.dataTransfer.setData("dealId",d.id)}>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-foreground leading-tight">{d.name}</p>
                        <button onClick={()=>{setEditDeal(d);setShowModal(true);}} className="p-0.5 rounded hover:bg-accent shrink-0"><ChevronDown className="w-3.5 h-3.5 text-muted-foreground"/></button>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{d.client?.name}</p>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-sm font-semibold text-foreground">{formatCurrency(d.value)}</span>
                        <span className="text-xs px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-medium">{d.probability}%</span>
                      </div>
                      {d.closeDate && <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1"><Calendar className="w-3 h-3"/>{format(new Date(d.closeDate),"MMM d, yyyy")}</p>}
                      <button onClick={()=>setExpandedDeal(expandedDeal===d.id?null:d.id)} className="text-xs text-primary mt-2 hover:underline">
                        {expandedDeal===d.id?"Hide activity":"Show activity"}
                      </button>
                      {expandedDeal===d.id && <ActivityPanel dealId={d.id} userId={userId}/>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50"><tr>{["Deal","Client","Value","Stage","Prob","Close Date",""].map(h=><th key={h} className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">
              {filtered.map(d=>(
                <tr key={d.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 font-medium text-foreground">{d.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{d.client?.name??"-"}</td>
                  <td className="px-4 py-3 font-semibold text-foreground">{formatCurrency(d.value)}</td>
                  <td className="px-4 py-3"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STAGE_COLORS[d.stage as DealStage]}`}>{d.stage}</span></td>
                  <td className="px-4 py-3 text-muted-foreground">{d.probability}%</td>
                  <td className="px-4 py-3 text-muted-foreground">{d.closeDate?format(new Date(d.closeDate),"MMM d, yyyy"):"-"}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <button onClick={()=>{setEditDeal(d);setShowModal(true);}} className="text-xs text-primary hover:underline">Edit</button>
                      {role==="ADMIN" && <button onClick={()=>deleteDeal(d.id)} className="text-xs text-destructive hover:underline">Delete</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length===0 && <div className="py-12 text-center text-muted-foreground text-sm">No deals found</div>}
        </div>
      )}
      {showModal && <DealModal deal={editDeal} clients={clients} users={users} partners={partners} role={role} userId={userId} onClose={()=>{setShowModal(false);setEditDeal(null);}} onSaved={load}/>}
    </div>
  );
}
