"use client";
import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import ImportClients from "@/components/ImportClients";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";
import { Plus, Search, ChevronDown, ChevronUp, X, Globe, Linkedin, Phone, Mail, MapPin, Download, Upload } from "lucide-react";
import { toast } from "sonner";

function ClientModal({ client, onClose, onSaved }: any) {
  const fields = [["name","Name *","text",true],["address","Address","text",false],["phone","Phone","tel",false],["website","Website","url",false],["linkedin","LinkedIn","url",false],["instagram","Instagram","url",false],["facebook","Facebook","url",false],["twitter","Twitter","url",false]];
  const [form, setForm] = useState<Record<string,string>>(Object.fromEntries(fields.map(([k])=>[k,client?.[k as string]??""])));
  const [custom, setCustom] = useState<Record<string, any>>(client?.customFields ?? {});
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const r = await fetch(client?`/api/clients/${client.id}`:"/api/clients", { method:client?"PUT":"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ ...form, customFields: custom }) });
    setSaving(false);
    if (r.ok) { toast.success(client?"Client updated":"Client created"); onSaved(); onClose(); } else toast.error((await r.json().catch(()=>null))?.error ?? "Failed");
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card">
          <h2 className="text-base font-semibold">{client?"Edit Client":"New Client"}</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent"><X className="w-4 h-4"/></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3">
          {fields.map(([key,label,type,req])=>(
            <div key={key as string}><label className="text-xs font-medium text-muted-foreground">{label as string}</label>
              <input type={type as string} required={!!req} className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                value={form[key as string]} onChange={e=>setForm(f=>({...f,[key as string]:e.target.value}))} /></div>
          ))}
          <CustomFieldInputs entity="CLIENT" values={custom} onChange={setCustom} />
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border hover:bg-accent">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold hover:bg-primary/90 disabled:opacity-50">{saving?"Saving...":client?"Update":"Create"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ContactModal({ clientId, contact, onClose, onSaved }: any) {
  const [form, setForm] = useState({ name:contact?.name??"", email:contact?.email??"", phone:contact?.phone??"", role:contact?.role??"", linkedin:contact?.linkedin??"" });
  const [custom, setCustom] = useState<Record<string, any>>(contact?.customFields ?? {});
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const r = await fetch(contact?`/api/contacts/${contact.id}`:"/api/contacts", { method:contact?"PUT":"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(contact?{...form,customFields:custom}:{...form,clientId,customFields:custom}) });
    setSaving(false);
    if (r.ok) { toast.success(contact?"Contact updated":"Contact added"); onSaved(); onClose(); } else toast.error((await r.json().catch(()=>null))?.error ?? "Failed");
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-semibold">{contact?"Edit Contact":"Add Contact"}</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent"><X className="w-4 h-4"/></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3">
          {[["name","Name *","text",true],["email","Email","email",false],["phone","Phone","tel",false],["role","Role / Title","text",false],["linkedin","LinkedIn","url",false]].map(([k,l,t,r])=>(
            <div key={k as string}><label className="text-xs font-medium text-muted-foreground">{l as string}</label>
              <input type={t as string} required={!!r} className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                value={(form as any)[k as string]} onChange={e=>setForm(f=>({...f,[k as string]:e.target.value}))} /></div>
          ))}
          <CustomFieldInputs entity="CONTACT" values={custom} onChange={setCustom} />
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border hover:bg-accent">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold hover:bg-primary/90 disabled:opacity-50">{saving?"Saving...":contact?"Update":"Add"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ClientsPage() {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "SALES_REP";
  const [clients, setClients] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string|null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [showClient, setShowClient] = useState(false);
  const [editClient, setEditClient] = useState<any>(null);
  const [showContact, setShowContact] = useState(false);
  const [editContact, setEditContact] = useState<any>(null);
  const [contactClientId, setContactClientId] = useState<string>("");
  const [showImport, setShowImport] = useState(false);

  const load = useCallback(() => fetch("/api/clients").then(r=>r.json()).then(d=>setClients(Array.isArray(d)?d:[])), []);
  useEffect(() => { load(); }, [load]);

  const loadDetail = useCallback(async (id: string) => {
    const d = await fetch(`/api/clients/${id}`).then(r=>r.json());
    setDetail(d);
  }, []);

  const deleteClient = async (id: string) => {
    if (!confirm("Delete client and all related data?")) return;
    const r = await fetch(`/api/clients/${id}`, { method:"DELETE" });
    if (r.ok) toast.success("Client deleted"); else toast.error("Only admins can delete clients");
    load();
  };
  const deleteContact = async (id: string) => {
    const r = await fetch(`/api/contacts/${id}`, { method:"DELETE" });
    if (r.ok) toast.success("Contact removed"); else toast.error("Remove failed");
    if (expanded) loadDetail(expanded);
  };

  const filtered = clients.filter(c=>!search||c.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-foreground">Clients</h1><p className="text-sm text-muted-foreground mt-0.5">{clients.length} total clients</p></div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground"/>
            <input placeholder="Search clients..." value={search} onChange={e=>setSearch(e.target.value)} className="pl-8 pr-3 h-8 border border-input rounded-lg text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring w-44"/></div>
          <a href="/api/export/clients" className="flex items-center gap-1.5 h-8 px-3 border border-border rounded-lg text-sm hover:bg-accent"><Download className="w-4 h-4"/>Clients CSV</a>
          <a href="/api/export/contacts" className="flex items-center gap-1.5 h-8 px-3 border border-border rounded-lg text-sm hover:bg-accent"><Download className="w-4 h-4"/>Contacts CSV</a>
          {role==="ADMIN" && <button onClick={()=>setShowImport(true)} className="flex items-center gap-1.5 h-8 px-3 border border-border rounded-lg text-sm hover:bg-accent"><Upload className="w-4 h-4"/>Import CSV</button>}
          <button onClick={()=>{setEditClient(null);setShowClient(true);}} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 active:scale-[0.98] transition-all"><Plus className="w-4 h-4"/>New Client</button>
        </div>
      </div>
      <div className="space-y-3">
        {filtered.map(c=>(
          <div key={c.id} className="bg-card border border-border rounded-xl overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <Link href={`/dashboard/clients/${c.id}`} className="font-semibold text-foreground hover:text-primary hover:underline">{c.name}</Link>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  {c.phone && <span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3"/>{c.phone}</span>}
                  {c.address && <span className="text-xs text-muted-foreground flex items-center gap-1"><MapPin className="w-3 h-3"/>{c.address}</span>}
                </div>
                <div className="flex items-center gap-2 mt-1.5">
                  {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-primary"><Globe className="w-3.5 h-3.5"/></a>}
                  {c.linkedin && <a href={c.linkedin} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-primary"><Linkedin className="w-3.5 h-3.5"/></a>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={()=>{setEditClient(c);setShowClient(true);}} className="text-xs text-primary hover:underline">Edit</button>
                {role==="ADMIN" && <button onClick={()=>deleteClient(c.id)} className="text-xs text-destructive hover:underline">Delete</button>}
                <button onClick={()=>{const next=expanded===c.id?null:c.id;setExpanded(next);if(next)loadDetail(next);}} className="p-1 rounded hover:bg-accent">
                  {expanded===c.id?<ChevronUp className="w-4 h-4"/>:<ChevronDown className="w-4 h-4"/>}
                </button>
              </div>
            </div>
            {expanded===c.id && (
              <div className="border-t border-border p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Contacts ({detail?.contacts?.length??0})</p>
                  <button onClick={()=>{setContactClientId(c.id);setEditContact(null);setShowContact(true);}} className="text-xs text-primary hover:underline flex items-center gap-1"><Plus className="w-3 h-3"/>Add Contact</button>
                </div>
                <div className="space-y-2">
                  {(detail?.contacts??[]).map((ct:any)=>(
                    <div key={ct.id} className="flex items-center justify-between bg-muted/50 rounded-lg px-3 py-2">
                      <div>
                        <p className="text-sm font-medium text-foreground">{ct.name}{ct.role&&<span className="text-xs text-muted-foreground"> · {ct.role}</span>}</p>
                        <div className="flex items-center gap-3 mt-0.5">
                          {ct.email&&<span className="text-xs text-muted-foreground flex items-center gap-1"><Mail className="w-3 h-3"/>{ct.email}</span>}
                          {ct.phone&&<span className="text-xs text-muted-foreground flex items-center gap-1"><Phone className="w-3 h-3"/>{ct.phone}</span>}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={()=>{setContactClientId(c.id);setEditContact(ct);setShowContact(true);}} className="text-xs text-primary hover:underline">Edit</button>
                        <button onClick={()=>deleteContact(ct.id)} className="text-xs text-destructive hover:underline">Remove</button>
                      </div>
                    </div>
                  ))}
                  {(detail?.contacts??[]).length===0&&<p className="text-xs text-muted-foreground">No contacts yet</p>}
                </div>
              </div>
            )}
          </div>
        ))}
        {filtered.length===0&&<div className="py-16 text-center text-muted-foreground">No clients found</div>}
      </div>
      {showClient&&<ClientModal client={editClient} onClose={()=>{setShowClient(false);setEditClient(null);}} onSaved={load}/>}
      {showImport&&<ImportClients onClose={()=>setShowImport(false)} onDone={load}/>}
      {showContact&&<ContactModal clientId={contactClientId} contact={editContact} onClose={()=>{setShowContact(false);setEditContact(null);}} onSaved={()=>loadDetail(contactClientId)}/>}
    </div>
  );
}
