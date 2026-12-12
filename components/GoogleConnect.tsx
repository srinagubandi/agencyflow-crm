"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { errorText } from "@/components/AuthCard";

export type GoogleStatus = { configured: boolean; available: boolean; connected: boolean; email?: string; lastSyncAt?: string | null; lastError?: string | null; redirectUri?: string };

export function useGoogleStatus() {
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const load = useCallback(() => fetch("/api/google/status").then((r) => (r.ok ? r.json() : null)).then(setStatus), []);
  useEffect(() => { load(); }, [load]);
  return { status, reload: load };
}

/** "Connect Google" panel on My Account: connect, sync now, disconnect. */
export default function GoogleConnect() {
  const { status, reload } = useGoogleStatus();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("google") === "connected") toast.success("Google connected. Syncing your recent emails and meetings…");
    if (q.get("google_error")) toast.error(q.get("google_error")!);
    if (q.get("google") || q.get("google_error")) window.history.replaceState(null, "", window.location.pathname);
    if (q.get("google") === "connected") syncNow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function syncNow(quiet = false) {
    setBusy(true);
    const r = await fetch("/api/google/sync", { method: "POST" });
    setBusy(false);
    if (!r.ok) { toast.error(await errorText(r)); reload(); return; }
    const d = await r.json();
    if (!quiet || d.emails || d.meetings) { const n = (k: number, w: string) => `${k} new ${w}${k === 1 ? "" : "s"}`; toast.success(`Synced: ${n(d.emails ?? 0, "email")}, ${n(d.meetings ?? 0, "meeting")} logged`); }
    reload();
  }
  async function disconnect() {
    if (!confirm("Disconnect Google? Emails and meetings already logged stay on the deals.")) return;
    const r = await fetch("/api/google/connect", { method: "DELETE" });
    if (!r.ok) return toast.error(await errorText(r));
    toast.success("Google disconnected");
    reload();
  }
  if (!status?.available) return null;
  const card = "bg-card border border-border rounded-xl p-5 space-y-3";
  return (
    <section id="google" className={card} data-testid="google-panel">
      <h2 className="text-sm font-semibold">Gmail and Google Calendar</h2>
      {!status.configured ? (
        <p className="text-sm text-muted-foreground">Google sync isn&apos;t switched on for this CRM yet. An admin can set it up under Settings.</p>
      ) : status.connected ? (
        <>
          <p className="text-sm">Connected as <span className="font-medium">{status.email}</span>.</p>
          <p className="text-xs text-muted-foreground">
            Emails and meetings with your clients&apos; contacts are logged on your deals. Nothing else in your mailbox or calendar is stored.
            {status.lastSyncAt ? ` Last synced ${formatDistanceToNow(new Date(status.lastSyncAt))} ago.` : " Not synced yet."}
          </p>
          {status.lastError && <p className="text-xs text-red-600" role="alert">{status.lastError}</p>}
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => syncNow()} disabled={busy} className="h-9 px-4 bg-primary text-white rounded-lg text-sm font-medium disabled:opacity-60">{busy ? "Syncing…" : "Sync now"}</button>
            {status.lastError && <a href="/api/google/connect" className="h-9 px-4 inline-flex items-center border border-border rounded-lg text-sm">Reconnect</a>}
            <button onClick={disconnect} className="h-9 px-4 border border-border rounded-lg text-sm text-destructive">Disconnect</button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Connect your Google account to log emails and meetings with clients on their deals automatically, and to send real calendar invites from a deal.</p>
          <a href="/api/google/connect" className="h-9 px-4 inline-flex items-center bg-primary text-white rounded-lg text-sm font-medium">Connect Google</a>
        </>
      )}
    </section>
  );
}

/** Admin setup steps on the Settings page. */
export function GoogleSetup() {
  const { status } = useGoogleStatus();
  if (!status?.redirectUri) return null;
  return (
    <section className="bg-card border border-border rounded-xl p-5 space-y-3 text-sm" data-testid="google-setup">
      <h2 className="text-sm font-semibold">Gmail and Google Calendar sync</h2>
      {status.configured ? (
        <p>Switched on. Each person connects their own Google account from <a className="text-primary hover:underline" href="/dashboard/account#google">My Account</a>.</p>
      ) : (
        <>
          <p className="text-muted-foreground">Off. To switch it on, once:</p>
          <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
            <li>In Google Cloud Console, create a project and enable the Gmail API and Google Calendar API.</li>
            <li>Set up the OAuth consent screen. Choose <span className="font-medium text-foreground">Internal</span> if everyone uses your Google Workspace, so no Google review is needed.</li>
            <li>Create an OAuth client ID (type: Web application) with this redirect URI:</li>
          </ol>
          <code className="block break-all bg-muted rounded-lg px-3 py-2 text-xs select-all">{status.redirectUri}</code>
          <p className="text-muted-foreground">Then add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> to this app&apos;s environment variables (Railway) and redeploy.</p>
        </>
      )}
    </section>
  );
}
