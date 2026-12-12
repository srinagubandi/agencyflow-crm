"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { format } from "date-fns";
import { ArrowLeft, Copy, Plus, Trash2 } from "lucide-react";
import ProposalDocument, { STATUS_STYLE } from "@/components/ProposalDocument";
import { useBranding } from "@/components/Branding";

const input = "w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";
const errOf = async (r: Response) => { const d = await r.json().catch(() => null); return d?.issues?.[0] ? `${d.issues[0].path}: ${d.issues[0].message}` : d?.error ?? "Something went wrong"; };
type Item = { description: string; quantity: number | string; unitPrice: number | string; recurring: boolean };

export default function ProposalEditor({ params }: { params: { id: string } }) {
  const router = useRouter();
  const branding = useBranding();
  const [p, setP] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState<{ title: string; intro: string; terms: string; discount: number | string; validUntil: string; items: Item[] }>({ title: "", intro: "", terms: "", discount: 0, validUntil: "", items: [] });
  const [dirty, setDirty] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/proposals/${params.id}`);
    if (!r.ok) return setMissing(true);
    const d = await r.json();
    setP(d);
    setForm({ title: d.title, intro: d.intro ?? "", terms: d.terms ?? "", discount: d.discount, validUntil: d.validUntil ? d.validUntil.slice(0, 10) : "", items: d.items });
    setDirty(false);
  }, [params.id]);
  useEffect(() => { load(); }, [load]);

  if (missing) return <div className="py-16 text-center text-muted-foreground">Proposal not found. <Link href="/dashboard/proposals" className="text-primary hover:underline">All proposals</Link></div>;
  if (!p) return <div className="py-16 text-center text-muted-foreground">Loading…</div>;

  const locked = p.status === "ACCEPTED" || p.status === "DECLINED";
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };
  const setItem = (i: number, patch: Partial<Item>) => set({ items: form.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });

  const save = async () => {
    if (p.status === "SENT" && !confirm("This proposal was already sent. Saving changes switches off the link you sent until you send it again. Continue?")) return false;
    setBusy(true);
    const body = { ...form, items: form.items.map((i) => ({ ...i, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })) };
    const r = await fetch(`/api/proposals/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) { toast.error(await errOf(r)); return false; }
    toast.success("Saved"); setLink(null); await load(); return true;
  };
  const send = async () => {
    if (dirty && !(await save())) return;
    setBusy(true);
    const r = await fetch(`/api/proposals/${p.id}/send`, { method: "POST" });
    setBusy(false);
    if (!r.ok) return toast.error(await errOf(r));
    setLink((await r.json()).link); toast.success("Ready to send. Copy the link to your client."); load();
  };
  const duplicate = async () => {
    const r = await fetch(`/api/proposals/${p.id}/duplicate`, { method: "POST" });
    if (!r.ok) return toast.error(await errOf(r));
    const d = await r.json(); toast.success(`Draft #${d.number} created`); router.push(`/dashboard/proposals/${d.id}`);
  };
  const remove = async () => {
    if (!confirm("Delete this proposal?")) return;
    const r = await fetch(`/api/proposals/${p.id}`, { method: "DELETE" });
    if (!r.ok) return toast.error(await errOf(r));
    toast.success("Deleted"); router.push(`/dashboard/deals/${p.deal.id}`);
  };
  const markWon = async () => {
    const r = await fetch(`/api/deals/${p.deal.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage: "WON" }) });
    if (!r.ok) return toast.error(await errOf(r));
    toast.success("Deal marked won"); load();
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <Link href={`/dashboard/deals/${p.deal.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" />{p.deal.name}</Link>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-foreground">Proposal #{p.number}</h1>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLE[p.status]}`} data-testid="proposal-status">{p.status.toLowerCase()}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {!locked && <button onClick={save} disabled={busy || !dirty} className="h-9 px-4 border border-border rounded-lg text-sm hover:bg-accent disabled:opacity-50">Save</button>}
          {!locked && <button onClick={send} disabled={busy} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-50">{p.status === "SENT" ? "New link" : "Send"}</button>}
          <button onClick={duplicate} className="h-9 px-4 border border-border rounded-lg text-sm hover:bg-accent">Duplicate</button>
          {p.status !== "ACCEPTED" && <button onClick={remove} className="h-9 px-3 text-sm text-destructive hover:underline">Delete</button>}
        </div>
      </div>

      {link && (
        <div className="bg-primary/10 border border-primary/30 rounded-xl p-4 space-y-2" data-testid="proposal-link">
          <p className="text-sm">Send this private link to your client. Anyone with it can view and answer the proposal. It isn&apos;t shown again; use &quot;New link&quot; if you lose it (the old one stops working).</p>
          <div className="flex gap-2 items-center">
            <code className="flex-1 text-xs break-all bg-background border border-border rounded px-2 py-1.5">{link}</code>
            <button onClick={() => navigator.clipboard?.writeText(link).then(() => toast.success("Copied"))} aria-label="Copy link" className="p-2 border border-border rounded-lg hover:bg-accent"><Copy className="w-4 h-4" /></button>
          </div>
        </div>
      )}
      {p.status === "SENT" && !link && <p className="text-sm text-muted-foreground">Sent {format(new Date(p.sentAt), "MMM d, yyyy")}{p.viewedAt ? ` · opened ${format(new Date(p.viewedAt), "MMM d, h:mm a")}` : " · not opened yet"}.</p>}
      {p.status === "ACCEPTED" && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-300 dark:border-green-800 rounded-xl p-4 text-sm flex flex-wrap items-center gap-3">
          <span className="flex-1">Accepted by <b>{p.responderName}</b> on {format(new Date(p.respondedAt), "MMM d, yyyy h:mm a")}.</span>
          {p.deal.stage !== "WON" && <button onClick={markWon} className="h-8 px-3 bg-green-600 text-white rounded-lg text-sm font-medium">Mark deal won</button>}
        </div>
      )}
      {p.status === "DECLINED" && <div className="bg-red-50 dark:bg-red-900/20 border border-red-300 dark:border-red-800 rounded-xl p-4 text-sm">Declined on {format(new Date(p.respondedAt), "MMM d, yyyy")}{p.declineReason ? `: “${p.declineReason}”` : "."}</div>}

      <div className="grid xl:grid-cols-2 gap-5">
        {!locked && (
          <div className="bg-card border border-border rounded-xl p-5 space-y-3">
            <label className="block text-xs font-medium text-muted-foreground">Title<input value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} className={input + " mt-1"} /></label>
            <label className="block text-xs font-medium text-muted-foreground">Introduction<textarea rows={3} value={form.intro} onChange={(e) => set({ intro: e.target.value })} className={input + " mt-1"} /></label>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Line items</p>
              <div className="space-y-2">
                {form.items.map((it, i) => (
                  <div key={i} className="grid grid-cols-12 gap-2 items-center" data-testid="item-row">
                    <input aria-label={`Item ${i + 1} description`} value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} placeholder="Description" className={input + " col-span-12 sm:col-span-5"} />
                    <input aria-label={`Item ${i + 1} quantity`} type="number" min="0" step="any" value={it.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} className={input + " col-span-3 sm:col-span-2"} />
                    <input aria-label={`Item ${i + 1} price`} type="number" min="0" step="0.01" value={it.unitPrice} onChange={(e) => setItem(i, { unitPrice: e.target.value })} className={input + " col-span-4 sm:col-span-2"} />
                    <label className="col-span-4 sm:col-span-2 text-xs flex items-center gap-1"><input type="checkbox" checked={it.recurring} onChange={(e) => setItem(i, { recurring: e.target.checked })} />Monthly</label>
                    <button aria-label={`Remove item ${i + 1}`} onClick={() => set({ items: form.items.filter((_, k) => k !== i) })} className="col-span-1 p-1 text-muted-foreground hover:text-destructive"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
              <button onClick={() => set({ items: [...form.items, { description: "", quantity: 1, unitPrice: 0, recurring: false }] })} className="mt-2 text-sm text-primary flex items-center gap-1 hover:underline"><Plus className="w-4 h-4" />Add item</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-muted-foreground">Discount on one-time ($)<input type="number" min="0" step="0.01" value={form.discount} onChange={(e) => set({ discount: e.target.value })} className={input + " mt-1"} /></label>
              <label className="block text-xs font-medium text-muted-foreground">Valid until<input type="date" value={form.validUntil} onChange={(e) => set({ validUntil: e.target.value })} className={input + " mt-1"} /></label>
            </div>
            <label className="block text-xs font-medium text-muted-foreground">Terms<textarea rows={4} value={form.terms} onChange={(e) => set({ terms: e.target.value })} className={input + " mt-1"} /></label>
          </div>
        )}
        <div className={locked ? "xl:col-span-2 max-w-3xl" : ""}>
          <p className="text-xs text-muted-foreground mb-2">{locked ? "What the client answered:" : "Preview"}</p>
          <ProposalDocument p={{ ...form, number: p.number }} agencyName={branding.agencyName} logoData={branding.logoData} clientName={p.deal.client.name} />
        </div>
      </div>
    </div>
  );
}
