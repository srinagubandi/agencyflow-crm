"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { format } from "date-fns";
import { Phone, Mail, Users, StickyNote, ArrowRightLeft, CheckSquare, DollarSign, Inbox, BarChart2, FileText } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

const ICON: Record<string, any> = {
  CALL: Phone, EMAIL: Mail, MEETING: Users, NOTE: StickyNote, STAGE_CHANGE: ArrowRightLeft,
  task: CheckSquare, commission: DollarSign, lead: Inbox, revenue: BarChart2, proposal: FileText,
};
const LABEL: Record<string, string> = { CALL: "Call", EMAIL: "Email", MEETING: "Meeting", NOTE: "Note", STAGE_CHANGE: "Stage", task: "Task", commission: "Commission", lead: "Lead", revenue: "Revenue", proposal: "Proposal" };

/** Activity timeline for one deal (with a form to log activity) or for a whole client. */
export default function Timeline({ dealId, clientId, canLog }: { dealId?: string; clientId?: string; canLog?: boolean }) {
  const [events, setEvents] = useState<any[] | null>(null);
  const [type, setType] = useState("NOTE");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("all");
  const qs = dealId ? `dealId=${dealId}` : `clientId=${clientId}`;

  const load = useCallback(async () => {
    const r = await fetch(`/api/timeline?${qs}`);
    setEvents(r.ok ? await r.json() : []);
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  const log = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notes.trim() || !dealId) return;
    setSaving(true);
    const r = await fetch("/api/activities", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dealId, type, notes }) });
    setSaving(false);
    if (!r.ok) { toast.error("Could not log activity"); return; }
    setNotes(""); toast.success("Activity logged"); load();
  };

  const shown = (events ?? []).filter((ev) => filter === "all" || (filter === "activity" ? ev.kind === "activity" && ev.type !== "STAGE_CHANGE" : filter === "stage" ? ev.type === "STAGE_CHANGE" : ev.kind === filter));

  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-4" data-testid="timeline">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-semibold text-foreground">Timeline</h2>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter timeline" className="border border-input rounded-lg px-2 h-8 text-xs bg-background">
          <option value="all">Everything</option>
          <option value="activity">Calls, emails, meetings, notes</option>
          <option value="stage">Stage changes</option>
          <option value="task">Tasks</option>
          <option value="commission">Commissions</option>
          <option value="proposal">Proposals</option>
          <option value="lead">Lead</option>
          {clientId && <option value="revenue">Revenue</option>}
        </select>
      </div>
      {canLog && dealId && (
        <form onSubmit={log} className="flex flex-col sm:flex-row sm:items-start gap-2">
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Activity type" className="border border-input rounded-lg px-2 h-9 text-sm bg-background">
            {["NOTE", "CALL", "EMAIL", "MEETING"].map((t) => <option key={t} value={t}>{t === "EMAIL" ? "Email (paste)" : LABEL[t]}</option>)}
          </select>
          {type === "EMAIL" ? (
            <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 10000))} rows={4} aria-label="Activity notes"
              placeholder="Paste the email here (subject, who it was from, and the message). Up to 10,000 characters."
              className="flex-1 border border-input rounded-lg px-3 py-2 text-sm bg-background" />
          ) : (
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What happened?" aria-label="Activity notes" maxLength={10000}
              className="flex-1 border border-input rounded-lg px-3 h-9 text-sm bg-background" />
          )}
          <button disabled={saving || !notes.trim()} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-50 sm:self-start">{type === "EMAIL" ? "Log email" : "Log"}</button>
        </form>
      )}
      {events === null ? <p className="text-sm text-muted-foreground">Loading…</p> : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing here yet.</p>
      ) : (
        <ol className="relative border-l border-border ml-2 space-y-4">
          {shown.map((ev) => {
            const key = ev.kind === "activity" ? ev.type : ev.kind;
            const Icon = ICON[key] ?? StickyNote;
            return (
              <li key={ev.id} className="ml-5" data-testid="timeline-event">
                <span className="absolute -left-3 flex items-center justify-center w-6 h-6 rounded-full bg-muted border border-border">
                  <Icon className="w-3 h-3 text-muted-foreground" />
                </span>
                <div className="text-sm text-foreground whitespace-pre-wrap break-words">
                  <span className="text-xs font-medium text-muted-foreground mr-2">{LABEL[key] ?? key}</span>
                  {ev.text}
                  {ev.kind === "commission" && <span className="ml-1 text-muted-foreground">· {formatCurrency(ev.meta.amount)} {ev.meta.status.toLowerCase()}{ev.meta.partner ? ` · ${ev.meta.partner}` : ""}</span>}
                  {ev.kind === "revenue" && <span className="ml-1 text-muted-foreground">· {formatCurrency(ev.meta.amount)}</span>}
                  {ev.kind === "task" && <span className="ml-1 text-muted-foreground">· {ev.meta.completed ? "done" : "open"}{ev.meta.assignee ? ` · ${ev.meta.assignee}` : ""}{ev.meta.dueDate ? ` · due ${format(new Date(ev.meta.dueDate), "MMM d")}` : ""}</span>}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {format(new Date(ev.at), "MMM d, yyyy h:mm a")}{ev.by ? ` · ${ev.by}` : ""}
                  {clientId && ev.dealId && <> · <Link href={`/dashboard/deals/${ev.dealId}`} className="text-primary hover:underline">{ev.dealName}</Link></>}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
