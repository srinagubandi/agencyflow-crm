"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { refreshCrmConfig } from "@/lib/useCrmConfig";

const ENTITIES = [["CLIENT", "Clients"], ["CONTACT", "Contacts"], ["DEAL", "Deals"]] as const;
const TYPES = [["TEXT", "Text"], ["NUMBER", "Number"], ["DATE", "Date"], ["SELECT", "Dropdown"], ["CHECKBOX", "Yes / no"]] as const;
const input = "border border-input rounded-lg px-2 h-9 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";
const typeLabel = (t: string) => TYPES.find(([k]) => k === t)?.[1] ?? t;

/** Add, rename, reorder, archive and restore custom fields. */
export default function CustomFieldSettings() {
  const [fields, setFields] = useState<any[]>([]);
  const [entity, setEntity] = useState<string>("CLIENT");
  const [label, setLabel] = useState("");
  const [type, setType] = useState("TEXT");
  const [options, setOptions] = useState("");
  const [required, setRequired] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetch("/api/custom-fields").then((r) => r.json()).then((d) => setFields(Array.isArray(d) ? d : [])), []);
  useEffect(() => { load(); }, [load]);

  const call = async (url: string, method: string, body: unknown, ok: string) => {
    setBusy(true);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    const d = await r.json().catch(() => null);
    if (!r.ok) { toast.error(d?.issues?.[0]?.message ?? d?.error ?? "Could not save"); return false; }
    toast.success(ok); load(); refreshCrmConfig(); return true;
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = options.split(",").map((o) => o.trim()).filter(Boolean);
    if (await call("/api/custom-fields", "POST", { entity, label, type, options: opts, required }, `Added "${label}"`)) {
      setLabel(""); setOptions(""); setRequired(false);
    }
  };
  const mine = fields.filter((f) => f.entity === entity);
  const active = mine.filter((f) => !f.archived);
  const move = (f: any, dir: -1 | 1) => {
    const i = active.indexOf(f), j = i + dir;
    if (j < 0 || j >= active.length) return;
    const order = [...active];
    [order[i], order[j]] = [order[j], order[i]];
    Promise.all(order.map((x, k) => fetch(`/api/custom-fields/${x.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position: k }) })))
      .then(() => { load(); refreshCrmConfig(); });
  };

  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-4" data-testid="custom-field-settings">
      <div>
        <h2 className="font-semibold text-foreground">Custom fields</h2>
        <p className="text-xs text-muted-foreground mt-0.5">Extra fields on clients, contacts and deals. Archiving hides a field but keeps what was entered.</p>
      </div>
      <div className="flex gap-1 border-b border-border">
        {ENTITIES.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setEntity(k)} className={`px-3 py-1.5 text-sm -mb-px border-b-2 ${entity === k ? "border-primary text-foreground font-medium" : "border-transparent text-muted-foreground"}`}>{l}</button>
        ))}
      </div>
      <ul className="space-y-2">
        {mine.length === 0 && <li className="text-sm text-muted-foreground">No custom fields yet.</li>}
        {mine.map((f) => (
          <li key={f.id} className={`flex items-center gap-2 text-sm ${f.archived ? "opacity-60" : ""}`} data-testid="custom-field-row">
            <span className="flex-1 min-w-0">
              <span className="font-medium text-foreground">{f.label}</span>
              <span className="text-xs text-muted-foreground"> · {typeLabel(f.type)}{f.required ? " · required" : ""}{f.type === "SELECT" ? ` · ${f.options.join(", ")}` : ""}{f.archived ? " · archived" : ""}</span>
            </span>
            {!f.archived && <>
              <button type="button" aria-label={`Move ${f.label} up`} onClick={() => move(f, -1)} className="px-1 text-muted-foreground hover:text-foreground">↑</button>
              <button type="button" aria-label={`Move ${f.label} down`} onClick={() => move(f, 1)} className="px-1 text-muted-foreground hover:text-foreground">↓</button>
              <button type="button" onClick={() => { const v = prompt("Field name", f.label); if (v && v.trim() && v !== f.label) call(`/api/custom-fields/${f.id}`, "PUT", { label: v }, "Renamed"); }} className="text-xs text-primary hover:underline">Rename</button>
              {f.type === "SELECT" && <button type="button" onClick={() => { const v = prompt("Options, separated by commas", f.options.join(", ")); if (v !== null) call(`/api/custom-fields/${f.id}`, "PUT", { options: v.split(",").map((o) => o.trim()).filter(Boolean) }, "Options saved"); }} className="text-xs text-primary hover:underline">Options</button>}
              <button type="button" onClick={() => call(`/api/custom-fields/${f.id}`, "PUT", { required: !f.required }, f.required ? "No longer required" : "Now required")} className="text-xs text-primary hover:underline">{f.required ? "Make optional" : "Make required"}</button>
            </>}
            <button type="button" onClick={() => call(`/api/custom-fields/${f.id}`, "PUT", { archived: !f.archived }, f.archived ? "Restored" : "Archived")} className="text-xs text-destructive hover:underline">{f.archived ? "Restore" : "Archive"}</button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex flex-wrap gap-2 items-end border-t border-border pt-4">
        <label className="text-xs text-muted-foreground flex flex-col gap-1">Field name<input required maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} className={input} placeholder="e.g. Practice size" /></label>
        <label className="text-xs text-muted-foreground flex flex-col gap-1">Type
          <select value={type} onChange={(e) => setType(e.target.value)} className={input}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        {type === "SELECT" && <label className="text-xs text-muted-foreground flex flex-col gap-1">Options (comma separated)<input required value={options} onChange={(e) => setOptions(e.target.value)} className={input} placeholder="Small, Medium, Large" /></label>}
        <label className="text-xs text-muted-foreground flex items-center gap-1 h-9"><input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} />Required</label>
        <button disabled={busy} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-60">Add field</button>
      </form>
    </div>
  );
}
