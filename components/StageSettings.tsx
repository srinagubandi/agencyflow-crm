"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { refreshCrmConfig, StageSetting } from "@/lib/useCrmConfig";

const FIXED = ["LEAD", "WON", "LOST"];
const input = "w-full border border-input rounded-lg px-2 py-1.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";

/** Rename pipeline stages, set default probabilities, turn middle stages off. */
export default function StageSettings() {
  const [stages, setStages] = useState<StageSetting[] | null>(null);
  const [apply, setApply] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetch("/api/config").then((r) => r.json()).then((d) => setStages(d.stages)); }, []);
  if (!stages) return null;

  const set = (i: number, patch: Partial<StageSetting>) => setStages(stages.map((s, j) => (i === j ? { ...s, ...patch } : s)));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const body = { stages: Object.fromEntries(stages.map((s) => [s.stage, { label: s.label, probability: Number(s.probability), hidden: s.hidden }])), applyToOpenDeals: apply };
    const r = await fetch("/api/settings/stages", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSaving(false);
    const d = await r.json().catch(() => null);
    if (!r.ok) return toast.error(d?.error ?? "Could not save stages");
    setStages(d.stages);
    refreshCrmConfig();
    toast.success(d.updatedDeals ? `Stages saved; ${d.updatedDeals} open deal(s) updated` : "Stages saved");
  };

  return (
    <form onSubmit={save} className="bg-card border border-border rounded-xl p-5 space-y-4" data-testid="stage-settings">
      <div>
        <h2 className="font-semibold text-foreground">Pipeline stages</h2>
        <p className="text-xs text-muted-foreground mt-0.5">Rename stages and set the default chance of winning. Lead, Won and Lost are always on; Won counts as 100% and Lost as 0%.</p>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-xs text-muted-foreground"><th className="text-left pb-2">Name</th><th className="text-left pb-2 w-24">Win %</th><th className="text-left pb-2 w-16">On</th></tr></thead>
        <tbody>
          {stages.map((s, i) => (
            <tr key={s.stage}>
              <td className="pr-2 py-1"><input aria-label={`${s.stage} name`} required maxLength={40} value={s.label} onChange={(e) => set(i, { label: e.target.value })} className={input} /></td>
              <td className="pr-2 py-1">
                <input aria-label={`${s.stage} probability`} type="number" min={0} max={100} required value={s.probability} disabled={s.stage === "WON" || s.stage === "LOST"}
                  onChange={(e) => set(i, { probability: e.target.value === "" ? ("" as any) : Number(e.target.value) })} className={input + " disabled:opacity-50"} />
              </td>
              <td className="py-1"><input aria-label={`${s.stage} on`} type="checkbox" checked={!s.hidden} disabled={FIXED.includes(s.stage)} onChange={(e) => set(i, { hidden: !e.target.checked })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />Update open deals to the new percentages</label>
      <button disabled={saving} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 disabled:opacity-60">{saving ? "Saving…" : "Save stages"}</button>
    </form>
  );
}
