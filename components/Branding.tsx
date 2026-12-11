"use client";
import { useEffect, useState } from "react";

export type Branding = { agencyName: string; logoData: string | null };
const DEFAULT: Branding = { agencyName: "CRM", logoData: null };

let cache: Promise<Branding> | null = null;
function load(): Promise<Branding> {
  if (!cache) {
    cache = fetch("/api/settings/public")
      .then((r) => (r.ok ? r.json() : DEFAULT))
      .catch(() => DEFAULT);
  }
  return cache;
}

/** Call after saving settings so every component picks up the new name and logo. */
export function refreshBranding() {
  cache = null;
  window.dispatchEvent(new Event("branding-changed"));
}

export function useBranding(): Branding {
  const [b, setB] = useState<Branding>(DEFAULT);
  useEffect(() => {
    let alive = true;
    const update = () => load().then((v) => { if (alive) { setB(v); document.title = `${v.agencyName} CRM`; } });
    update();
    window.addEventListener("branding-changed", update);
    return () => { alive = false; window.removeEventListener("branding-changed", update); };
  }, []);
  return b;
}

/** The agency logo, or a lettered tile when no logo is uploaded. */
export function BrandMark({ size = 32, branding }: { size?: number; branding: Branding }) {
  if (branding.logoData) {
    return <img src={branding.logoData} alt={branding.agencyName} style={{ height: size, maxWidth: size * 4 }} className="w-auto object-contain shrink-0" />;
  }
  return (
    <div style={{ width: size, height: size, fontSize: size * 0.45 }}
      className="rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-bold shrink-0">
      {branding.agencyName.trim()[0]?.toUpperCase() ?? "C"}
    </div>
  );
}
