"use client";
import { signIn, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import AuthCard, { buttonCls, Field, inputCls } from "@/components/AuthCard";
import { useBranding } from "@/components/Branding";

export default function LoginPage() {
  const { status } = useSession();
  const router = useRouter();
  const branding = useBranding();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (status === "authenticated") router.push("/dashboard");
  }, [status, router]);

  // A brand-new copy has no users yet: send the first visitor to setup.
  useEffect(() => {
    fetch("/api/setup").then((r) => r.json()).then((d) => { if (d?.needsSetup) router.replace("/setup"); }).catch(() => {});
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const result = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (result?.error) {
      setError(result.error.includes("Too many") ? result.error : "Invalid email or password. Please try again.");
    } else {
      router.push("/dashboard");
    }
  }

  return (
    <AuthCard title={branding.agencyName} subtitle="Sign in to your CRM">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Email">
          <input id="email" type="email" autoComplete="email" required value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={inputCls} />
        </Field>
        <Field label="Password">
          <input id="password" type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className={inputCls} />
        </Field>
        {error && <p className="text-sm text-destructive text-center" role="alert">{error}</p>}
        <button type="submit" disabled={loading} className={buttonCls}>{loading ? "Signing in…" : "Sign In"}</button>
      </form>
      <p className="text-center text-xs text-muted-foreground">
        <Link href="/forgot-password" className="text-primary hover:underline">Forgot your password?</Link>
      </p>
    </AuthCard>
  );
}
