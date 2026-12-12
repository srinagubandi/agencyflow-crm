"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { BrandMark, refreshBranding } from "@/components/Branding";
import { errorText } from "@/components/AuthCard";
import StageSettings from "@/components/StageSettings";
import CustomFieldSettings from "@/components/CustomFieldSettings";
import { GoogleSetup } from "@/components/GoogleConnect";

const MAX_BYTES = 500 * 1024;

export default function SettingsPageWrapper() {
  return <Suspense><SettingsPage /></Suspense>;
}

function SettingsPage() {
  const params = useSearchParams();
  const welcome = params.get("welcome") === "1";
  const [agencyName, setAgencyName] = useState("");
  const [logoData, setLogoData] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/settings").then((r) => r.json()).then((d) => { setAgencyName(d.agencyName ?? ""); setLogoData(d.logoData ?? null); });
  }, []);

  function pickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast.error("Use a PNG, JPEG or WebP image");
    if (file.size > MAX_BYTES) return toast.error("Logo must be under 500 KB");
    const reader = new FileReader();
    reader.onload = () => setLogoData(String(reader.result));
    reader.readAsDataURL(file);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const r = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agencyName, logoData }) });
    setSaving(false);
    if (!r.ok) return toast.error(await errorText(r));
    refreshBranding();
    toast.success("Settings saved");
  }

  const input = "mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";
  return (
    <div className="space-y-5 max-w-2xl">
      <div><h1 className="text-2xl font-bold text-foreground">Settings</h1><p className="text-sm text-muted-foreground mt-0.5">Your agency's name and logo, pipeline stages and custom fields</p></div>
      {welcome && (
        <div className="bg-primary/10 border border-primary/30 rounded-xl p-4 text-sm text-foreground">
          Your CRM is ready. Add your logo here, then <Link href="/dashboard/team" className="text-primary font-medium hover:underline">invite your team and partners</Link>.
        </div>
      )}
      <form onSubmit={save} className="bg-card border border-border rounded-xl p-5 space-y-5">
        <label className="block"><span className="text-xs font-medium text-muted-foreground">Agency name</span>
          <input required maxLength={100} value={agencyName} onChange={(e) => setAgencyName(e.target.value)} className={input} /></label>
        <div>
          <span className="text-xs font-medium text-muted-foreground">Logo</span>
          <div className="mt-2 flex items-center gap-4">
            <BrandMark size={56} branding={{ agencyName: agencyName || "C", logoData }} />
            <div className="flex gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} className="h-8 px-3 border border-border rounded-lg text-sm hover:bg-accent">Upload logo</button>
              {logoData && <button type="button" onClick={() => setLogoData(null)} className="h-8 px-3 text-sm text-destructive hover:underline">Remove</button>}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pickLogo} />
          </div>
          <p className="text-xs text-muted-foreground mt-2">PNG, JPEG or WebP, under 500 KB.</p>
        </div>
        <button disabled={saving} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-60">{saving ? "Saving…" : "Save settings"}</button>
      </form>
      <StageSettings />
      <CustomFieldSettings />
      <GoogleSetup />
    </div>
  );
}
