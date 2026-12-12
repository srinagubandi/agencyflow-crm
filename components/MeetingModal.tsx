"use client";
import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { errorText } from "@/components/AuthCard";

const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Creates a real Google Calendar event for a deal; Google emails the invites. */
export default function MeetingModal({ dealId, clientName, contacts, onClose, onDone }: { dealId: string; clientName: string; contacts: string[]; onClose: () => void; onDone: () => void }) {
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(10, 0, 0, 0);
  const [f, setF] = useState({ title: `Meeting: ${clientName}`, start: localInput(tomorrow), minutes: "30", details: "" });
  const [picked, setPicked] = useState<string[]>(contacts.slice(0, 1));
  const [busy, setBusy] = useState(false);
  const input = "mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background";
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const r = await fetch("/api/google/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId, title: f.title, start: new Date(f.start).toISOString(), minutes: Number(f.minutes), guests: picked, details: f.details || undefined }) });
    setBusy(false);
    if (!r.ok) return toast.error(await errorText(r));
    const d = await r.json();
    toast.success(picked.length ? `Invite sent to ${picked.length} ${picked.length === 1 ? "guest" : "guests"}` : "Added to your calendar", { action: d.link ? { label: "Open", onClick: () => window.open(d.link, "_blank", "noopener") } : undefined });
    onDone();
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card rounded-2xl shadow-2xl w-full max-w-md border border-border">
        <div className="flex items-center justify-between p-5 border-b border-border"><h2 className="text-base font-semibold">Send a calendar invite</h2><button onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button></div>
        <form onSubmit={submit} className="p-5 space-y-3">
          <label className="block text-sm"><span className="text-xs font-medium text-muted-foreground">Title (guests see this)</span><input required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={input} /></label>
          <div className="grid grid-cols-3 gap-3">
            <label className="block text-sm col-span-2"><span className="text-xs font-medium text-muted-foreground">Starts</span><input required type="datetime-local" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className={input} /></label>
            <label className="block text-sm"><span className="text-xs font-medium text-muted-foreground">Length</span>
              <select value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} className={input}>{[15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
          </div>
          <fieldset className="text-sm"><legend className="text-xs font-medium text-muted-foreground mb-1">Invite</legend>
            {contacts.length === 0 && <p className="text-xs text-muted-foreground">This client has no contact emails yet.</p>}
            {contacts.map((c) => (
              <label key={c} className="flex items-center gap-2 py-0.5"><input type="checkbox" checked={picked.includes(c)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c] : p.filter((x) => x !== c)))} />{c}</label>
            ))}
          </fieldset>
          <label className="block text-sm"><span className="text-xs font-medium text-muted-foreground">Agenda (optional, guests see this)</span><textarea rows={2} maxLength={2000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} className={input + " resize-none"} /></label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border">Cancel</button>
            <button disabled={busy} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold disabled:opacity-50">{busy ? "Sending…" : picked.length ? "Send invite" : "Add to my calendar"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
