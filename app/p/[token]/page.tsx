"use client";
import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import ProposalDocument from "@/components/ProposalDocument";

/** The page a client opens from a proposal link. No sign-in: the link itself is the key. */
export default function PublicProposal({ params }: { params: { token: string } }) {
  const [p, setP] = useState<any>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"" | "accept" | "decline">("");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/public/proposals/${params.token}`);
    const d = await r.json().catch(() => null);
    if (!r.ok) return setError(d?.error ?? "This link isn't valid.");
    setP(d);
    document.title = `${d.title} · ${d.agencyName}`;
  }, [params.token]);
  useEffect(() => { load(); }, [load]);

  const answer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setFormError("");
    const body = mode === "accept" ? { action: "accept", name, agree } : { action: "decline", reason };
    const r = await fetch(`/api/public/proposals/${params.token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    const d = await r.json().catch(() => null);
    if (!r.ok) return setFormError(d?.issues?.[0]?.message ?? d?.error ?? "Something went wrong");
    setMode(""); load();
  };

  if (error) return <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50"><p className="text-slate-600 max-w-md text-center">{error}</p></main>;
  if (!p) return <main className="min-h-screen bg-slate-50" />;

  const input = "w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-900";
  return (
    <main className="min-h-screen bg-slate-50 py-8 px-4 print:bg-white print:p-0">
      <div className="max-w-3xl mx-auto space-y-4">
        <ProposalDocument p={p} agencyName={p.agencyName} logoData={p.logoData} clientName={p.clientName} />
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-slate-900 print:hidden" data-testid="proposal-answer">
          {p.status === "ACCEPTED" && <p className="text-green-700 font-medium">Accepted by {p.responderName} on {format(new Date(p.respondedAt), "MMMM d, yyyy")}. Thank you!</p>}
          {p.status === "DECLINED" && <p className="text-slate-700">You declined this proposal on {format(new Date(p.respondedAt), "MMMM d, yyyy")}.</p>}
          {p.status === "SENT" && p.expired && <p className="text-amber-700">This proposal has expired. Please ask your contact for an updated one.</p>}
          {p.status === "SENT" && !p.expired && !mode && (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setMode("accept")} className="h-10 px-5 bg-green-600 text-white rounded-lg font-medium">Accept proposal</button>
              <button onClick={() => setMode("decline")} className="h-10 px-5 border border-slate-300 rounded-lg">Decline</button>
              <button onClick={() => window.print()} className="h-10 px-5 text-slate-600 hover:underline ml-auto">Print / save as PDF</button>
            </div>
          )}
          {mode === "accept" && (
            <form onSubmit={answer} className="space-y-3">
              <label className="block text-sm">Your full name<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={input + " mt-1"} autoComplete="name" /></label>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />I accept this proposal and its terms on behalf of {p.clientName}.</label>
              {formError && <p className="text-sm text-red-600">{formError}</p>}
              <div className="flex gap-2"><button disabled={busy} className="h-10 px-5 bg-green-600 text-white rounded-lg font-medium disabled:opacity-50">Confirm acceptance</button><button type="button" onClick={() => setMode("")} className="h-10 px-4 text-slate-600">Cancel</button></div>
            </form>
          )}
          {mode === "decline" && (
            <form onSubmit={answer} className="space-y-3">
              <label className="block text-sm">Anything you&apos;d like us to know? (optional)<textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} className={input + " mt-1"} /></label>
              {formError && <p className="text-sm text-red-600">{formError}</p>}
              <div className="flex gap-2"><button disabled={busy} className="h-10 px-5 bg-slate-800 text-white rounded-lg font-medium disabled:opacity-50">Decline proposal</button><button type="button" onClick={() => setMode("")} className="h-10 px-4 text-slate-600">Cancel</button></div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
