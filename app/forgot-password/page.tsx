"use client";
import { useState } from "react";
import Link from "next/link";
import AuthCard, { buttonCls, errorText, Field, inputCls } from "@/components/AuthCard";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<null | { emailEnabled: boolean }>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setSending(true);
    const r = await fetch("/api/password/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    setSending(false);
    if (!r.ok) return setError(await errorText(r));
    setResult(await r.json());
  }

  return (
    <AuthCard title="Reset your password">
      {result ? (
        <div className="space-y-4 text-sm text-center text-foreground">
          {result.emailEnabled
            ? <p>If an account exists for <b>{email}</b>, a reset link is on its way. It works for 1 hour.</p>
            : <p>Password emails aren't set up for this CRM yet. Ask an admin to send you a reset link from the Team page.</p>}
          <Link href="/login" className={buttonCls}>Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email"><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} autoComplete="email" /></Field>
          {error && <p className="text-sm text-destructive text-center" role="alert">{error}</p>}
          <button disabled={sending} className={buttonCls}>{sending ? "Sending…" : "Send reset link"}</button>
          <p className="text-center text-xs"><Link href="/login" className="text-primary hover:underline">Back to sign in</Link></p>
        </form>
      )}
    </AuthCard>
  );
}
