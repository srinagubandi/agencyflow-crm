"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import AuthCard, { buttonCls, errorText, Field, inputCls } from "@/components/AuthCard";
import { refreshBranding } from "@/components/Branding";

export default function SetupPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [form, setForm] = useState({ agencyName: "", name: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/setup").then((r) => r.json()).then((d) => (d?.needsSetup ? setReady(true) : router.replace("/login")));
  }, [router]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirm) return setError("Passwords don't match");
    setSaving(true);
    const { confirm, ...body } = form;
    const r = await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { setSaving(false); return setError(await errorText(r)); }
    refreshBranding();
    await signIn("credentials", { email: form.email, password: form.password, redirect: false });
    router.replace("/dashboard/settings?welcome=1");
  }

  if (!ready) return null;
  return (
    <AuthCard title="Set up your CRM" subtitle="Name this copy and create the first admin login.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Agency name"><input required value={form.agencyName} onChange={set("agencyName")} className={inputCls} placeholder="Acme Marketing" /></Field>
        <Field label="Your name"><input required value={form.name} onChange={set("name")} className={inputCls} autoComplete="name" /></Field>
        <Field label="Your email"><input required type="email" value={form.email} onChange={set("email")} className={inputCls} autoComplete="email" /></Field>
        <Field label="Password" hint="At least 10 characters"><input required type="password" minLength={10} value={form.password} onChange={set("password")} className={inputCls} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><input required type="password" value={form.confirm} onChange={set("confirm")} className={inputCls} autoComplete="new-password" /></Field>
        {error && <p className="text-sm text-destructive text-center" role="alert">{error}</p>}
        <button disabled={saving} className={buttonCls}>{saving ? "Setting up…" : "Create admin and continue"}</button>
      </form>
    </AuthCard>
  );
}
