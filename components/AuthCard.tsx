"use client";
import { BrandMark, useBranding } from "@/components/Branding";

export const inputCls =
  "w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 transition";
export const buttonCls =
  "w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground rounded-lg px-4 py-2.5 text-sm font-semibold hover:opacity-90 transition disabled:opacity-60";

/** Centered card used by login, setup, invite and password pages. */
export default function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const branding = useBranding();
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="bg-card border border-border rounded-xl shadow-sm p-8 space-y-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <BrandMark size={56} branding={branding} />
            <div>
              <h1 className="text-xl font-bold text-foreground">{title}</h1>
              {subtitle && <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>}
            </div>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** Turns an API error response into one readable line. */
export async function errorText(r: Response, fallback = "Something went wrong") {
  try {
    const d = await r.json();
    if (d?.issues?.length) return d.issues[0].message;
    return d?.error ?? fallback;
  } catch {
    return fallback;
  }
}
