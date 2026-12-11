"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, signOut, useSession } from "next-auth/react";
import Link from "next/link";
import AuthCard, { buttonCls, errorText, Field, inputCls } from "@/components/AuthCard";

const ROLE: Record<string, string> = { ADMIN: "an admin", SALES_REP: "a sales rep", PARTNER: "a referral partner" };

export default function InvitePage({ params }: { params: { token: string } }) {
  const router = useRouter();
  const { status } = useSession();
  const [invite, setInvite] = useState<any>(null);
  const [invalid, setInvalid] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/invites/${params.token}`).then(async (r) => {
      if (!r.ok) return setInvalid(await errorText(r, "This invite link is no longer valid."));
      const d = await r.json();
      setInvite(d); setName(d.name ?? "");
    });
  }, [params.token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) return setError("Passwords don't match");
    setSaving(true);
    const r = await fetch(`/api/invites/${params.token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, password }) });
    if (!r.ok) { setSaving(false); return setError(await errorText(r)); }
    if (status === "authenticated") await signOut({ redirect: false });
    await signIn("credentials", { email: invite.email, password, redirect: false });
    router.replace("/dashboard");
  }

  if (invalid) {
    return (
      <AuthCard title="Invite not valid" subtitle={invalid}>
        <Link href="/login" className={buttonCls}>Go to sign in</Link>
      </AuthCard>
    );
  }
  if (!invite) return null;
  return (
    <AuthCard title={`Join ${invite.agencyName}`} subtitle={`You've been invited as ${ROLE[invite.role]}. Set your password to finish.`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email"><input value={invite.email} disabled className={inputCls + " opacity-70"} /></Field>
        <Field label="Your name"><input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} autoComplete="name" /></Field>
        <Field label="Password" hint="At least 10 characters"><input required type="password" minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><input required type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} autoComplete="new-password" /></Field>
        {error && <p className="text-sm text-destructive text-center" role="alert">{error}</p>}
        <button disabled={saving} className={buttonCls}>{saving ? "Creating account…" : "Create my account"}</button>
      </form>
    </AuthCard>
  );
}
