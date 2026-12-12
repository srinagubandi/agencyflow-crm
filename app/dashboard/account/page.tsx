"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { signOut, useSession } from "next-auth/react";
import { errorText } from "@/components/AuthCard";
import GoogleConnect from "@/components/GoogleConnect";

export default function AccountPage() {
  const { update } = useSession();
  const [me, setMe] = useState<any>(null);
  const [name, setName] = useState("");
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => { fetch("/api/account").then((r) => r.json()).then((d) => { setMe(d); setName(d.name ?? ""); }); }, []);

  async function put(body: object) {
    setBusy(true);
    const r = await fetch("/api/account", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) { toast.error(await errorText(r)); return false; }
    return true;
  }
  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (await put({ name })) { toast.success("Name updated"); update(); }
  }
  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return toast.error("New passwords don't match");
    if (await put({ currentPassword: pw.currentPassword, newPassword: pw.newPassword })) {
      toast.success("Password changed. Sign in again with your new password.");
      setPw({ currentPassword: "", newPassword: "", confirm: "" });
      setTimeout(() => signOut({ callbackUrl: "/login" }), 1200);
    }
  }

  const input = "mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";
  const btn = "h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-60";
  if (!me) return null;
  return (
    <div className="space-y-5 max-w-xl">
      <div><h1 className="text-2xl font-bold text-foreground">My Account</h1><p className="text-sm text-muted-foreground mt-0.5">{me.email}</p></div>
      <form onSubmit={saveName} className="bg-card border border-border rounded-xl p-5 space-y-4">
        <label className="block"><span className="text-xs font-medium text-muted-foreground">Name</span>
          <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
        <button disabled={busy} className={btn}>Save name</button>
      </form>
      <form onSubmit={savePassword} className="bg-card border border-border rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold">Change password</h2>
        <label className="block"><span className="text-xs font-medium text-muted-foreground">Current password</span>
          <input required type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} className={input} /></label>
        <label className="block"><span className="text-xs font-medium text-muted-foreground">New password (at least 10 characters)</span>
          <input required minLength={10} type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} className={input} /></label>
        <label className="block"><span className="text-xs font-medium text-muted-foreground">Confirm new password</span>
          <input required type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className={input} /></label>
        <button disabled={busy} className={btn}>Change password</button>
      </form>
      <GoogleConnect />
    </div>
  );
}
