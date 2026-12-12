"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Copy } from "lucide-react";

const input = "border border-input rounded-lg px-2 h-9 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring";
const copy = (s: string) => navigator.clipboard?.writeText(s).then(() => toast.success("Copied"), () => toast.error("Copy failed; select the text instead"));
const errOf = async (r: Response) => { const d = await r.json().catch(() => null); return d?.issues?.[0]?.message ?? d?.error ?? "Something went wrong"; };

function Secret({ label, value, onDone }: { label: string; value: string; onDone: () => void }) {
  return (
    <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 rounded-lg p-3 space-y-2" data-testid="one-time-secret">
      <p className="text-sm font-medium">{label} Copy it now; it won&apos;t be shown again.</p>
      <div className="flex gap-2 items-center">
        <code className="flex-1 text-xs break-all bg-background border border-border rounded px-2 py-1.5">{value}</code>
        <button type="button" onClick={() => copy(value)} className="p-2 border border-border rounded-lg hover:bg-accent" aria-label="Copy"><Copy className="w-4 h-4" /></button>
      </div>
      <button type="button" onClick={onDone} className="text-xs text-primary hover:underline">I&apos;ve saved it</button>
    </div>
  );
}

function ApiKeys() {
  const [keys, setKeys] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const load = useCallback(() => fetch("/api/api-keys").then((r) => r.json()).then((d) => setKeys(Array.isArray(d) ? d : [])), []);
  useEffect(() => { load(); }, [load]);
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch("/api/api-keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    if (!r.ok) return toast.error(await errOf(r));
    setFresh((await r.json()).token); setName(""); load();
  };
  const revoke = async (k: any) => {
    if (!confirm(`Revoke "${k.name}"? Anything using it stops working immediately.`)) return;
    const r = await fetch(`/api/api-keys/${k.id}`, { method: "DELETE" });
    if (!r.ok) return toast.error(await errOf(r));
    toast.success("Key revoked"); load();
  };
  return (
    <section className="bg-card border border-border rounded-xl p-5 space-y-4" data-testid="api-keys">
      <div>
        <h2 className="font-semibold text-foreground">API keys</h2>
        <p className="text-xs text-muted-foreground mt-0.5">A key can do anything you can do as an admin, except manage keys, webhooks or the team. Keep keys secret and revoke any you no longer use.</p>
      </div>
      {fresh && <Secret label="Your new API key." value={fresh} onDone={() => setFresh(null)} />}
      <ul className="divide-y divide-border">
        {keys.length === 0 && <li className="text-sm text-muted-foreground py-2">No keys yet.</li>}
        {keys.map((k) => (
          <li key={k.id} className={`py-2 flex items-center gap-3 text-sm ${k.revokedAt ? "opacity-50" : ""}`} data-testid="api-key-row">
            <div className="flex-1 min-w-0">
              <p className="font-medium text-foreground">{k.name} <code className="text-xs text-muted-foreground">crm_{k.prefix}_…</code></p>
              <p className="text-xs text-muted-foreground">
                Created {format(new Date(k.createdAt), "MMM d, yyyy")} by {k.user?.name ?? k.user?.email} · {k.revokedAt ? `revoked ${format(new Date(k.revokedAt), "MMM d")}` : k.lastUsedAt ? `last used ${format(new Date(k.lastUsedAt), "MMM d, h:mm a")}` : "never used"}
              </p>
            </div>
            {!k.revokedAt && <button onClick={() => revoke(k)} className="text-xs text-destructive hover:underline">Revoke</button>}
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="flex gap-2">
        <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="What is it for? e.g. Zapier" aria-label="Key name" className={input + " flex-1"} />
        <button className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium">Create key</button>
      </form>
    </section>
  );
}

function Webhooks() {
  const [data, setData] = useState<{ events: string[]; webhooks: any[] }>({ events: [], webhooks: [] });
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => fetch("/api/webhooks").then((r) => r.json()).then((d) => d?.webhooks && setData(d)), []);
  useEffect(() => { load(); }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch("/api/webhooks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, events }) });
    if (!r.ok) return toast.error(await errOf(r));
    setFresh((await r.json()).secret); setUrl(""); setEvents([]); load();
  };
  const put = async (id: string, body: any, ok: string) => {
    const r = await fetch(`/api/webhooks/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) return toast.error(await errOf(r));
    if (body.rotateSecret) setFresh((await r.json()).secret);
    toast.success(ok); load();
  };
  const test = async (id: string) => {
    const r = await fetch(`/api/webhooks/${id}/test`, { method: "POST" });
    const d = await r.json().catch(() => null);
    if (!r.ok) return toast.error(d?.error ?? "Test failed");
    if (d.ok) toast.success(`Delivered (HTTP ${d.status})`); else toast.error(`Not delivered: ${d.error}`);
    load();
  };
  const del = async (id: string) => {
    if (!confirm("Delete this webhook?")) return;
    const r = await fetch(`/api/webhooks/${id}`, { method: "DELETE" });
    if (!r.ok) return toast.error(await errOf(r));
    toast.success("Webhook deleted"); load();
  };
  const toggle = (ev: string) => setEvents((xs) => (xs.includes(ev) ? xs.filter((x) => x !== ev) : [...xs, ev]));

  return (
    <section className="bg-card border border-border rounded-xl p-5 space-y-4" data-testid="webhooks">
      <div>
        <h2 className="font-semibold text-foreground">Webhooks</h2>
        <p className="text-xs text-muted-foreground mt-0.5">We POST JSON to your URL when the events you pick happen. Each request is signed; a webhook that fails 20 times in a row is paused.</p>
      </div>
      {fresh && <Secret label="Signing secret." value={fresh} onDone={() => setFresh(null)} />}
      <ul className="space-y-3">
        {data.webhooks.length === 0 && <li className="text-sm text-muted-foreground">No webhooks yet.</li>}
        {data.webhooks.map((h) => (
          <li key={h.id} className="border border-border rounded-lg p-3 space-y-2" data-testid="webhook-row">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`w-2 h-2 rounded-full ${!h.active ? "bg-muted-foreground" : h.lastError ? "bg-red-500" : h.lastStatus ? "bg-green-500" : "bg-amber-400"}`} />
              <code className="flex-1 min-w-0 truncate">{h.url}</code>
              <button onClick={() => test(h.id)} className="text-xs text-primary hover:underline">Send test</button>
              <button onClick={() => put(h.id, { active: !h.active }, h.active ? "Paused" : "Resumed")} className="text-xs text-primary hover:underline">{h.active ? "Pause" : "Resume"}</button>
              <button onClick={() => put(h.id, { rotateSecret: true }, "Secret rotated")} className="text-xs text-primary hover:underline">New secret</button>
              <button onClick={() => setOpen(open === h.id ? null : h.id)} className="text-xs text-primary hover:underline">Deliveries</button>
              <button onClick={() => del(h.id)} className="text-xs text-destructive hover:underline">Delete</button>
            </div>
            <p className="text-xs text-muted-foreground">{h.events.join(", ")} · secret {h.secret}{!h.active ? " · paused" : ""}{h.lastError ? ` · last error: ${h.lastError}` : ""}</p>
            {open === h.id && (
              <table className="w-full text-xs">
                <tbody className="divide-y divide-border">
                  {h.deliveries.length === 0 && <tr><td className="py-1 text-muted-foreground">No deliveries yet</td></tr>}
                  {h.deliveries.map((d: any) => (
                    <tr key={d.id}><td className="py-1">{format(new Date(d.createdAt), "MMM d, h:mm:ss a")}</td><td>{d.event}</td><td className={d.error ? "text-destructive" : "text-green-600"}>{d.error ?? `HTTP ${d.status}`}</td><td className="text-right">{d.durationMs} ms</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="space-y-2 border-t border-border pt-4">
        <input required type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/crm-webhook" aria-label="Webhook URL" className={input + " w-full"} />
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {data.events.map((ev) => (
            <label key={ev} className="text-xs flex items-center gap-1"><input type="checkbox" checked={events.includes(ev)} onChange={() => toggle(ev)} />{ev}</label>
          ))}
        </div>
        <button disabled={events.length === 0} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-50">Add webhook</button>
      </form>
    </section>
  );
}

const ENDPOINTS: [string, string, string][] = [
  ["GET", "/api/clients", "List clients (with contacts)"],
  ["POST", "/api/clients", "Create a client: { name, website?, phone?, customFields? }"],
  ["GET", "/api/clients/:id", "One client with contacts and deals"],
  ["POST", "/api/contacts", "Add a contact: { clientId, name, email?, phone?, role? }"],
  ["GET", "/api/deals", "List deals"],
  ["POST", "/api/deals", "Create a deal: { name, clientId, value?, stage?, closeDate?, partnerId?, monthlyValue? }"],
  ["PUT", "/api/deals/:id", "Update a deal, e.g. { stage: \"WON\" }"],
  ["POST", "/api/activities", "Log activity: { dealId, type: CALL|EMAIL|MEETING|NOTE, notes }"],
  ["GET", "/api/leads", "List partner leads"],
  ["POST", "/api/leads", "Submit a lead for a partner: { partnerId, companyName, contactName?, email?, phone?, website?, notes? }"],
  ["GET", "/api/commissions", "List commissions"],
  ["GET", "/api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD", "Report numbers"],
  ["GET", "/api/search?q=…", "Search everything"],
  ["GET", "/api/export/deals", "CSV export (also clients, contacts)"],
];

export default function DevelopersPage() {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="space-y-5 max-w-3xl">
      <div><h1 className="text-2xl font-bold text-foreground">API &amp; webhooks</h1><p className="text-sm text-muted-foreground mt-0.5">Connect this CRM to other tools.</p></div>
      <ApiKeys />
      <Webhooks />
      <section className="bg-card border border-border rounded-xl p-5 space-y-3 text-sm">
        <h2 className="font-semibold text-foreground">How to use the API</h2>
        <p>Send your key in the <code>Authorization</code> header. Requests and responses are JSON.</p>
        <pre className="text-xs bg-muted rounded-lg p-3 overflow-x-auto">{`curl ${origin}/api/deals \\
  -H "Authorization: Bearer crm_XXXXXXXX_..."`}</pre>
        <table className="w-full text-xs">
          <tbody className="divide-y divide-border">
            {ENDPOINTS.map(([m, p, d]) => <tr key={m + p}><td className="py-1 pr-2 font-mono">{m}</td><td className="py-1 pr-2 font-mono">{p}</td><td className="py-1 text-muted-foreground">{d}</td></tr>)}
          </tbody>
        </table>
        <p>Errors come back as <code>{`{ "error": "…" }`}</code> with a 4xx status. Keys are limited to 600 requests a minute.</p>
        <h3 className="font-semibold pt-2">Checking webhook signatures</h3>
        <p>Each webhook has <code>X-CRM-Timestamp</code> and <code>X-CRM-Signature: sha256=…</code> headers. The signature is an HMAC-SHA256 of <code>timestamp + &quot;.&quot; + raw body</code> using your signing secret. Reject requests whose timestamp is more than 5 minutes old.</p>
        <pre className="text-xs bg-muted rounded-lg p-3 overflow-x-auto">{`const expected = crypto.createHmac("sha256", SECRET)
  .update(req.headers["x-crm-timestamp"] + "." + rawBody).digest("hex");
const ok = crypto.timingSafeEqual(Buffer.from("sha256=" + expected),
  Buffer.from(req.headers["x-crm-signature"]));`}</pre>
      </section>
    </div>
  );
}
