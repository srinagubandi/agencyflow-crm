"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Copy, Plus, X } from "lucide-react";
import { errorText } from "@/components/AuthCard";

const ROLE_LABEL: Record<string, string> = { ADMIN: "Admin", SALES_REP: "Sales rep", PARTNER: "Partner" };
const input = "mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";

function LinkBox({ title, link, emailed, onClose }: { title: string; link: string; emailed: boolean; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-lg p-5 space-y-4">
        <div className="flex items-center justify-between"><h2 className="text-base font-semibold">{title}</h2><button onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button></div>
        <p className="text-sm text-muted-foreground">{emailed ? "We emailed this link. You can also copy it and send it yourself:" : "Email isn't set up yet, so copy this link and send it to them yourself:"}</p>
        <div className="flex gap-2">
          <input readOnly value={link} className={input + " mt-0 font-mono text-xs"} onFocus={(e) => e.target.select()} data-testid="share-link" />
          <button onClick={() => { navigator.clipboard?.writeText(link); toast.success("Link copied"); }} className="h-9 px-3 border border-border rounded-lg text-sm hover:bg-accent flex items-center gap-1"><Copy className="w-3.5 h-3.5" />Copy</button>
        </div>
      </div>
    </div>
  );
}

function InviteModal({ partners, onClose, onDone }: any) {
  const unlinked = partners.filter((p: any) => !p.userId);
  const [form, setForm] = useState({ email: "", name: "", role: "SALES_REP", partnerId: "", partnerName: "" });
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: any) => setForm((f) => ({ ...f, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const body: any = { email: form.email, name: form.name, role: form.role };
    if (form.role === "PARTNER") { if (form.partnerId) body.partnerId = form.partnerId; else body.partnerName = form.partnerName; }
    const r = await fetch("/api/team/invites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSaving(false);
    if (!r.ok) return toast.error(await errorText(r));
    onDone(await r.json());
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <form onSubmit={submit} className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between"><h2 className="text-base font-semibold">Invite someone</h2><button type="button" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button></div>
        <label className="block"><span className="text-xs font-medium text-muted-foreground">Email *</span><input required type="email" value={form.email} onChange={set("email")} className={input} /></label>
        <label className="block"><span className="text-xs font-medium text-muted-foreground">Name</span><input value={form.name} onChange={set("name")} className={input} /></label>
        <label className="block"><span className="text-xs font-medium text-muted-foreground">Role</span>
          <select value={form.role} onChange={set("role")} className={input}>
            <option value="SALES_REP">Sales rep: works their own deals and tasks</option>
            <option value="ADMIN">Admin: everything, including team, revenue and commissions</option>
            <option value="PARTNER">Partner: sees only their referrals and commissions</option>
          </select></label>
        {form.role === "PARTNER" && (
          <div className="space-y-3 border border-border rounded-lg p-3">
            {unlinked.length > 0 && (
              <label className="block"><span className="text-xs font-medium text-muted-foreground">Existing partner company</span>
                <select value={form.partnerId} onChange={set("partnerId")} className={input}>
                  <option value="">New partner company…</option>
                  {unlinked.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select></label>
            )}
            {!form.partnerId && (
              <label className="block"><span className="text-xs font-medium text-muted-foreground">New partner company name *</span>
                <input required value={form.partnerName} onChange={set("partnerName")} className={input} /></label>
            )}
            <p className="text-xs text-muted-foreground">Set commission rates on the Partners page.</p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 px-4 border border-border rounded-lg text-sm">Cancel</button>
          <button disabled={saving} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-60">{saving ? "Creating…" : "Create invite"}</button>
        </div>
      </form>
    </div>
  );
}

export default function TeamPage() {
  const [data, setData] = useState<any>(null);
  const [partners, setPartners] = useState<any[]>([]);
  const [inviting, setInviting] = useState(false);
  const [shared, setShared] = useState<null | { title: string; link: string; emailed: boolean }>(null);

  const load = useCallback(async () => {
    const [t, p] = await Promise.all([fetch("/api/team").then((r) => r.json()), fetch("/api/partners").then((r) => r.json())]);
    setData(t); setPartners(Array.isArray(p) ? p : []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(url: string, method: string, body?: object) {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) { toast.error(await errorText(r)); return null; }
    return r.json();
  }
  const updateUser = async (id: string, body: object, msg: string) => { if (await act(`/api/team/users/${id}`, "PUT", body)) { toast.success(msg); load(); } };
  const resetLink = async (u: any) => { const d = await act(`/api/team/users/${u.id}/reset-link`, "POST"); if (d) setShared({ title: `Password reset link for ${u.name ?? u.email}`, ...d }); };
  const resend = async (i: any) => { const d = await act(`/api/team/invites/${i.id}/resend`, "POST"); if (d) { setShared({ title: `New invite link for ${i.email}`, ...d }); load(); } };
  const revoke = async (i: any) => { if (!confirm(`Cancel the invite for ${i.email}?`)) return; if (await act(`/api/team/invites/${i.id}`, "DELETE")) { toast.success("Invite cancelled"); load(); } };

  if (!data) return null;
  const th = "text-left px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide";
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold text-foreground">Team</h1><p className="text-sm text-muted-foreground mt-0.5">Staff and partner logins for this CRM</p></div>
        <button onClick={() => setInviting(true)} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90"><Plus className="w-4 h-4" />Invite</button>
      </div>
      {!data.emailEnabled && (
        <p className="text-xs text-muted-foreground bg-muted/50 border border-border rounded-lg px-3 py-2">Email sending isn't set up, so invite and reset links are shown for you to copy and send.</p>
      )}

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50"><tr>{["Name", "Email", "Role", "Status", ""].map((h) => <th key={h} className={`${th} ${h === "Email" || h === "Status" ? "hidden sm:table-cell" : ""}`}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {data.users.map((u: any) => {
              const self = u.id === data.currentUserId;
              return (
                <tr key={u.id} className={u.active ? "" : "opacity-60"}>
                  <td className="px-4 py-3 font-medium">{u.name ?? "-"}{self && <span className="text-xs text-muted-foreground"> (you)</span>}<p className="sm:hidden text-xs font-normal text-muted-foreground break-all">{u.email}{u.active ? "" : " · Deactivated"}</p></td>
                  <td className="hidden sm:table-cell px-4 py-3 text-muted-foreground">{u.email}</td>
                  <td className="px-4 py-3">
                    {u.role === "PARTNER" || self ? <span>{ROLE_LABEL[u.role]}{u.partner ? ` · ${u.partner.name}` : ""}</span> : (
                      <select aria-label={`Role for ${u.email}`} value={u.role} onChange={(e) => updateUser(u.id, { role: e.target.value }, "Role updated")} className="border border-input rounded px-2 py-1 text-sm bg-background">
                        <option value="SALES_REP">Sales rep</option><option value="ADMIN">Admin</option>
                      </select>
                    )}
                  </td>
                  <td className="hidden sm:table-cell px-4 py-3">{u.active ? "Active" : "Deactivated"}</td>
                  <td className="px-4 py-3">
                    {!self && (
                      <div className="flex gap-3 justify-end">
                        {u.active && <button onClick={() => resetLink(u)} className="text-xs text-primary hover:underline">Reset password</button>}
                        {u.active
                          ? <button onClick={() => confirm(`Deactivate ${u.email}? They will be signed out and can't sign in.`) && updateUser(u.id, { active: false }, "User deactivated")} className="text-xs text-destructive hover:underline">Deactivate</button>
                          : <button onClick={() => updateUser(u.id, { active: true }, "User reactivated")} className="text-xs text-primary hover:underline">Reactivate</button>}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div>
        <h2 className="text-sm font-semibold mb-2">Pending invites</h2>
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          {data.invites.length === 0 ? <div className="py-8 text-center text-muted-foreground text-sm">No pending invites</div> : (
            <table className="w-full text-sm">
              <thead className="bg-muted/50"><tr>{["Email", "Role", "Expires", ""].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                {data.invites.map((i: any) => {
                  const expired = new Date(i.expiresAt) < new Date();
                  return (
                    <tr key={i.id}>
                      <td className="px-4 py-3">{i.email}{i.name ? <span className="text-muted-foreground"> · {i.name}</span> : null}</td>
                      <td className="px-4 py-3">{ROLE_LABEL[i.role]}{i.partner ? ` · ${i.partner.name}` : ""}</td>
                      <td className="px-4 py-3 text-muted-foreground">{expired ? "Expired" : format(new Date(i.expiresAt), "MMM d")}</td>
                      <td className="px-4 py-3"><div className="flex gap-3 justify-end">
                        <button onClick={() => resend(i)} className="text-xs text-primary hover:underline">New link</button>
                        <button onClick={() => revoke(i)} className="text-xs text-destructive hover:underline">Cancel</button>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {inviting && <InviteModal partners={partners} onClose={() => setInviting(false)} onDone={(d: any) => { setInviting(false); setShared({ title: `Invite for ${d.email}`, link: d.link, emailed: d.emailed }); load(); }} />}
      {shared && <LinkBox {...shared} onClose={() => setShared(null)} />}
    </div>
  );
}
