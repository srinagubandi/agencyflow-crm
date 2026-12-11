"use client";
import { useState } from "react";
import Link from "next/link";
import AuthCard, { buttonCls, errorText, Field, inputCls } from "@/components/AuthCard";

export default function ResetPasswordPage({ params }: { params: { token: string } }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) return setError("Passwords don't match");
    setSaving(true);
    const r = await fetch("/api/password/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: params.token, password }) });
    setSaving(false);
    if (!r.ok) return setError(await errorText(r));
    setDone(true);
  }

  return (
    <AuthCard title="Choose a new password">
      {done ? (
        <div className="space-y-4 text-center text-sm">
          <p>Your password has been changed.</p>
          <Link href="/login" className={buttonCls}>Sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password" hint="At least 10 characters"><input required type="password" minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} autoComplete="new-password" /></Field>
          <Field label="Confirm new password"><input required type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} autoComplete="new-password" /></Field>
          {error && <p className="text-sm text-destructive text-center" role="alert">{error}</p>}
          <button disabled={saving} className={buttonCls}>{saving ? "Saving…" : "Change password"}</button>
        </form>
      )}
    </AuthCard>
  );
}
