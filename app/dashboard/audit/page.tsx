"use client";
import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { Download } from "lucide-react";

const ENTITIES = ["Client", "Contact", "Deal", "Lead", "Partner", "Commission", "Revenue", "User", "Invite", "Settings", "CustomField"];
const input = "border border-input rounded-lg px-2 h-8 text-sm bg-background";

function Changes({ changes }: { changes: any }) {
  if (!changes) return null;
  const entries = Object.entries(changes);
  return (
    <ul className="mt-1 space-y-0.5">
      {entries.map(([k, v]: [string, any]) => (
        <li key={k} className="text-xs text-muted-foreground break-words">
          <span className="font-medium">{k}</span>:{" "}
          {Array.isArray(v) && v.length === 2 ? <>{fmt(v[0])} → {fmt(v[1])}</> : fmt(v)}
        </li>
      ))}
    </ul>
  );
}
const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

export default function AuditPage() {
  const [items, setItems] = useState<any[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [entity, setEntity] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);

  const qs = useCallback((extra: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    if (entity) p.set("entity", entity);
    if (q.trim()) p.set("q", q.trim());
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return p.toString();
  }, [entity, q, from, to]);

  const load = useCallback(async (more?: string) => {
    setLoading(true);
    const r = await fetch(`/api/audit?${qs(more ? { cursor: more } : {})}`);
    const d = r.ok ? await r.json() : { items: [], nextCursor: null };
    setItems((prev) => (more ? [...prev, ...d.items] : d.items));
    setCursor(d.nextCursor);
    setLoading(false);
  }, [qs]);
  useEffect(() => { const t = setTimeout(() => load(), 250); return () => clearTimeout(t); }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-foreground">Audit log</h1><p className="text-sm text-muted-foreground mt-0.5">Who changed what, and when. Entries can&apos;t be edited or deleted.</p></div>
        <a href={`/api/audit?${qs({ format: "csv" })}`} className="flex items-center gap-1.5 h-8 px-3 border border-border rounded-lg text-sm hover:bg-accent w-fit"><Download className="w-4 h-4" />Export CSV</a>
      </div>
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <select aria-label="Record type" value={entity} onChange={(e) => setEntity(e.target.value)} className={input}>
          <option value="">All records</option>
          {ENTITIES.map((e) => <option key={e} value={e}>{e === "CustomField" ? "Custom field" : e}</option>)}
        </select>
        <input aria-label="Search log" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className={input + " w-48"} />
        <label className="flex items-center gap-1">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} /></label>
        <label className="flex items-center gap-1">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} /></label>
      </div>
      <div className="bg-card border border-border rounded-xl divide-y divide-border" data-testid="audit-list">
        {items.length === 0 && !loading && <p className="p-6 text-center text-sm text-muted-foreground">No entries</p>}
        {items.map((a) => (
          <div key={a.id} className="p-4 flex flex-col sm:flex-row gap-1 sm:gap-4" data-testid="audit-row">
            <div className="sm:w-44 shrink-0 text-xs text-muted-foreground">{format(new Date(a.createdAt), "MMM d, yyyy h:mm a")}</div>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-foreground"><span className="font-medium">{a.actorName ?? "System"}</span> · {a.summary}</p>
              <Changes changes={a.changes} />
            </div>
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground shrink-0">{a.entity}</span>
          </div>
        ))}
      </div>
      {cursor && <button disabled={loading} onClick={() => load(cursor)} className="h-9 px-4 border border-border rounded-lg text-sm hover:bg-accent disabled:opacity-50">{loading ? "Loading…" : "Load more"}</button>}
    </div>
  );
}
