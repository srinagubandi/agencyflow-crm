"use client";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { format } from "date-fns";
import { AlertTriangle, Plus, X } from "lucide-react";
import { errorText } from "@/components/AuthCard";
import { formatCurrency } from "@/lib/utils";

const input = "mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";
const label = "text-xs font-medium text-muted-foreground";
const STATUS_STYLE: Record<string, string> = {
  Received: "bg-amber-100 text-amber-800", "In progress": "bg-blue-100 text-blue-800", Won: "bg-green-100 text-green-800",
  Lost: "bg-slate-200 text-slate-700", "Not accepted": "bg-red-100 text-red-800",
  SUBMITTED: "bg-amber-100 text-amber-800", ACCEPTED: "bg-green-100 text-green-800", REJECTED: "bg-red-100 text-red-800",
};

function Modal({ title, onClose, children }: any) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border"><h2 className="text-base font-semibold">{title}</h2><button onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button></div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function LeadForm({ partners, isAdmin, onDone, onClose }: any) {
  const [f, setF] = useState({ companyName: "", contactName: "", email: "", phone: "", website: "", notes: "", partnerId: "" });
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: any) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    const r = await fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    setSaving(false);
    if (!r.ok) return toast.error(await errorText(r));
    toast.success("Lead submitted. Thank you!");
    onDone();
  }
  return (
    <Modal title="Submit a lead" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {isAdmin && <label className="block"><span className={label}>Referred by *</span>
          <select required value={f.partnerId} onChange={set("partnerId")} className={input}><option value="">Choose partner…</option>{partners.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        <label className="block"><span className={label}>Company / practice name *</span><input required value={f.companyName} onChange={set("companyName")} className={input} /></label>
        <label className="block"><span className={label}>Contact name</span><input value={f.contactName} onChange={set("contactName")} className={input} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className={label}>Email</span><input type="email" value={f.email} onChange={set("email")} className={input} /></label>
          <label className="block"><span className={label}>Phone</span><input value={f.phone} onChange={set("phone")} className={input} /></label>
        </div>
        <label className="block"><span className={label}>Website</span><input value={f.website} onChange={set("website")} className={input} placeholder="example.com" /></label>
        <label className="block"><span className={label}>Notes (what do they need?)</span><textarea rows={3} value={f.notes} onChange={set("notes")} className={input + " resize-none"} /></label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border">Cancel</button>
          <button disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold disabled:opacity-50">{saving ? "Submitting…" : "Submit lead"}</button>
        </div>
      </form>
    </Modal>
  );
}

function AcceptModal({ lead, users, clients, onClose, onDone }: any) {
  const [f, setF] = useState({ salesRepId: "", clientId: "", dealName: lead.companyName, value: "" });
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: any) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    const r = await fetch(`/api/leads/${lead.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "accept", ...f }) });
    setSaving(false);
    if (!r.ok) return toast.error(await errorText(r));
    toast.success("Lead accepted and deal created");
    onDone();
  }
  return (
    <Modal title={`Accept ${lead.companyName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className={label}>Assign to</span>
          <select value={f.salesRepId} onChange={set("salesRepId")} className={input}><option value="">Me</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name ?? u.email}</option>)}</select></label>
        <label className="block"><span className={label}>Client</span>
          <select value={f.clientId} onChange={set("clientId")} className={input}><option value="">Create new client "{lead.companyName}"</option>{clients.map((c: any) => <option key={c.id} value={c.id}>Add to existing: {c.name}</option>)}</select></label>
        <label className="block"><span className={label}>Deal name</span><input value={f.dealName} onChange={set("dealName")} className={input} /></label>
        <label className="block"><span className={label}>Estimated value ($)</span><input type="number" min="0" value={f.value} onChange={set("value")} className={input} /></label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border">Cancel</button>
          <button disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold disabled:opacity-50">{saving ? "Accepting…" : "Accept and create deal"}</button>
        </div>
      </form>
    </Modal>
  );
}

function RejectModal({ lead, onClose, onDone }: any) {
  const [reason, setReason] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch(`/api/leads/${lead.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reject", reason }) });
    if (!r.ok) return toast.error(await errorText(r));
    toast.success("Lead declined");
    onDone();
  }
  return (
    <Modal title={`Decline ${lead.companyName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className={label}>Reason (the partner will see this) *</span><textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className={input + " resize-none"} /></label>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border">Cancel</button>
          <button className="px-4 py-2 rounded-lg text-sm bg-destructive text-white font-semibold">Decline lead</button></div>
      </form>
    </Modal>
  );
}

export default function LeadsPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "";
  const isAdmin = role === "ADMIN";
  const [leads, setLeads] = useState<any[]>([]);
  const [tab, setTab] = useState("SUBMITTED");
  const [partners, setPartners] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [accepting, setAccepting] = useState<any>(null);
  const [rejecting, setRejecting] = useState<any>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/leads");
    setLeads(r.ok ? await r.json() : []);
    if (isAdmin) {
      const [p, u, c] = await Promise.all(["/api/partners", "/api/users", "/api/clients"].map((x) => fetch(x).then((r) => r.json())));
      setPartners(Array.isArray(p) ? p : []); setUsers(Array.isArray(u) ? u : []); setClients(Array.isArray(c) ? c : []);
    }
  }, [isAdmin]);
  useEffect(() => { if (role) load(); }, [role, load]);

  const done = () => { setShowForm(false); setAccepting(null); setRejecting(null); load(); };
  const shown = isAdmin ? leads.filter((l) => l.status === tab) : leads;
  const counts = { SUBMITTED: 0, ACCEPTED: 0, REJECTED: 0 } as Record<string, number>;
  leads.forEach((l) => { if (counts[l.status] !== undefined) counts[l.status]++; });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold text-foreground">{isAdmin ? "Lead inbox" : "My leads"}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{isAdmin ? "Leads sent in by partners. Accept to create a client and deal, or decline with a reason." : "Send us a lead and follow it here. You'll get an email as it moves along."}</p></div>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 whitespace-nowrap shrink-0"><Plus className="w-4 h-4" />Submit a lead</button>
      </div>

      {isAdmin && (
        <div className="flex gap-2">
          {[["SUBMITTED", "To review"], ["ACCEPTED", "Accepted"], ["REJECTED", "Declined"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`h-8 px-3 rounded-lg text-sm border ${tab === k ? "bg-primary/10 border-primary text-primary" : "border-border"}`}>{l} ({counts[k]})</button>
          ))}
        </div>
      )}

      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {shown.length === 0 && <div className="py-12 text-center text-muted-foreground text-sm">{isAdmin ? "Nothing here" : "No leads yet. Use Submit a lead to send your first one."}</div>}
        {shown.map((l) => (
          <div key={l.id} className="p-4 flex flex-col sm:flex-row sm:items-start gap-3" data-testid="lead-row">
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold text-foreground">{l.companyName}</p>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLE[l.status] ?? ""}`}>{isAdmin ? ({ SUBMITTED: "To review", ACCEPTED: l.deal ? `Deal: ${l.deal.stage.toLowerCase()}` : "Accepted", REJECTED: "Declined" } as any)[l.status] : l.status}</span>
              </div>
              <p className="text-sm text-muted-foreground">{[l.contactName, l.email, l.phone, l.website].filter(Boolean).join(" · ") || "No contact details"}</p>
              {l.notes && <p className="text-sm text-foreground whitespace-pre-wrap">{l.notes}</p>}
              {isAdmin && l.duplicateNote && l.status === "SUBMITTED" && <p className="text-xs text-amber-700 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" />Possible duplicate: {l.duplicateNote}</p>}
              {l.rejectReason && <p className="text-xs text-destructive">Reason: {l.rejectReason}</p>}
              {!isAdmin && l.dealValue != null && <p className="text-xs text-green-700">Won: {formatCurrency(l.dealValue)}</p>}
              <p className="text-xs text-muted-foreground">{isAdmin ? `From ${l.partner?.name} · ` : ""}Sent {format(new Date(l.createdAt), "MMM d, yyyy")}{isAdmin && l.deal?.salesRep ? ` · Rep: ${l.deal.salesRep.name}` : ""}</p>
            </div>
            {isAdmin && l.status === "SUBMITTED" && (
              <div className="flex gap-2 shrink-0">
                <button onClick={() => setAccepting(l)} className="h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium">Accept</button>
                <button onClick={() => setRejecting(l)} className="h-8 px-3 border border-border rounded-lg text-sm">Decline</button>
              </div>
            )}
          </div>
        ))}
      </div>

      {showForm && <LeadForm partners={partners} isAdmin={isAdmin} onClose={() => setShowForm(false)} onDone={done} />}
      {accepting && <AcceptModal lead={accepting} users={users} clients={clients} onClose={() => setAccepting(null)} onDone={done} />}
      {rejecting && <RejectModal lead={rejecting} onClose={() => setRejecting(null)} onDone={done} />}
    </div>
  );
}
