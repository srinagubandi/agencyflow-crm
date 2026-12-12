"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { format } from "date-fns";
import { ArrowLeft } from "lucide-react";
import Timeline from "@/components/Timeline";
import DealProposals from "@/components/DealProposals";
import AddToCalendar from "@/components/AddToCalendar";
import MeetingModal from "@/components/MeetingModal";
import { useGoogleStatus } from "@/components/GoogleConnect";
import { formatCurrency } from "@/lib/utils";
import { useCrmConfig } from "@/lib/useCrmConfig";
import { CustomFieldValues } from "@/components/CustomFieldInputs";

export default function DealDetailPage({ params }: { params: { id: string } }) {
  const { data: session } = useSession();
  const role = (session?.user as any)?.role ?? "";
  const staff = role === "ADMIN" || role === "SALES_REP";
  const { stages, stageLabel } = useCrmConfig();
  const [deal, setDeal] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [tick, setTick] = useState(0);
  const [guests, setGuests] = useState<string[]>([]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/deals/${params.id}`);
    if (!r.ok) { setMissing(true); return; }
    setDeal(await r.json());
  }, [params.id]);
  useEffect(() => { load(); }, [load]);
  // Client contacts become suggested guests for a meeting.
  useEffect(() => {
    if (!staff || !deal?.client?.id) return;
    fetch(`/api/clients/${deal.client.id}`).then((r) => (r.ok ? r.json() : null)).then((c) => setGuests((c?.contacts ?? []).map((x: any) => x.email).filter(Boolean)));
  }, [staff, deal?.client?.id]);

  // Google: real invites when connected, and a quiet sync of new emails/meetings when the deal is opened.
  const { status: google } = useGoogleStatus();
  const [meeting, setMeeting] = useState(false);
  const googleOn = staff && !!google?.configured && !!google?.connected;
  useEffect(() => {
    if (!googleOn) return;
    fetch("/api/google/sync?auto=1", { method: "POST" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d && (d.emails || d.meetings)) setTick((t) => t + 1); });
  }, [googleOn]);

  const moveTo = async (stage: string) => {
    const r = await fetch(`/api/deals/${params.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage }) });
    if (!r.ok) { toast.error((await r.json().catch(() => null))?.error ?? "Could not change stage"); return; }
    toast.success(`Moved to ${stageLabel(stage)}`);
    await load(); setTick((t) => t + 1);
  };

  if (missing) return <div className="py-16 text-center text-muted-foreground">Deal not found. <Link href="/dashboard/deals" className="text-primary hover:underline">Back to deals</Link></div>;
  if (!deal) return <div className="py-16 text-center text-muted-foreground">Loading…</div>;

  const row = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-3 py-1.5 text-sm border-b border-border last:border-0"><span className="text-muted-foreground">{k}</span><span className="text-foreground text-right">{v}</span></div>
  );

  return (
    <div className="space-y-5 max-w-5xl">
      <Link href="/dashboard/deals" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4" />Deals</Link>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{deal.name}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {staff ? <Link href={`/dashboard/clients/${deal.client.id}`} className="hover:underline text-primary">{deal.client.name}</Link> : deal.client.name}
            {" · "}{formatCurrency(deal.value)}
          </p>
        </div>
        {staff && (
          <div className="flex items-center gap-4 flex-wrap">
          {googleOn && <button onClick={() => setMeeting(true)} className="text-xs text-primary hover:underline">Send invite</button>}
          <AddToCalendar uid={`deal-${deal.id}-${Date.now()}@crm`} label={googleOn ? "Calendar link" : "Schedule meeting"} event={{
            // Guests see the event, so it carries no internal deal name or CRM link.
            title: `Meeting: ${deal.client.name}`,
            start: (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; })(), minutes: 30,
            guests,
          }} />
          <label className="text-sm flex items-center gap-2">
            <span className="text-muted-foreground">Stage</span>
            <select value={deal.stage} onChange={(e) => moveTo(e.target.value)} aria-label="Stage" className="border border-input rounded-lg px-2 h-9 bg-background">
              {stages.filter((s) => !s.hidden || s.stage === deal.stage).map((s) => <option key={s.stage} value={s.stage}>{s.label}</option>)}
            </select>
          </label>
          </div>
        )}
      </div>
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="space-y-5">
        <div className="bg-card border border-border rounded-xl p-5 h-fit">
          <h2 className="font-semibold text-foreground mb-2">Details</h2>
          {row("Stage", stageLabel(deal.stage))}
          {row("Value", formatCurrency(deal.value))}
          {deal.monthlyValue ? row("Monthly retainer", formatCurrency(deal.monthlyValue)) : null}
          {staff && row("Probability", `${deal.probability}%`)}
          {row("Expected close", deal.closeDate ? format(new Date(deal.closeDate), "MMM d, yyyy") : "—")}
          {deal.stage === "WON" && deal.wonAt && row("Won on", format(new Date(deal.wonAt), "MMM d, yyyy"))}
          {deal.lostAt && row("Lost on", format(new Date(deal.lostAt), "MMM d, yyyy"))}
          {row("Sales rep", deal.salesRep?.name ?? "—")}
          {row("Partner", deal.partner?.name ?? "—")}
          {staff && <CustomFieldValues entity="DEAL" values={deal.customFields} />}
          {staff && deal.notes && <div className="pt-3"><p className="text-xs text-muted-foreground mb-1">Notes</p><p className="text-sm whitespace-pre-wrap">{deal.notes}</p></div>}
        </div>
        {staff && <DealProposals dealId={deal.id} dealName={deal.name} />}
        </div>
        <div className="lg:col-span-2">
          {staff ? <Timeline key={tick} dealId={deal.id} canLog /> : <p className="text-sm text-muted-foreground">Your contact at the agency keeps this deal up to date.</p>}
        </div>
      </div>
      {meeting && <MeetingModal dealId={deal.id} clientName={deal.client.name} contacts={guests} onClose={() => setMeeting(false)} onDone={() => { setMeeting(false); setTick((t) => t + 1); }} />}
    </div>
  );
}
