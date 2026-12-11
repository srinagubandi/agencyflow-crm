"use client";
import { useState } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { parseCsv, rowsToObjects } from "@/lib/csv";

const ACTION_LABEL: Record<string, string> = { create: "New client", add_contact: "Add contact", skip: "Skip", error: "Error" };

/** Upload a CSV, preview what would happen (dry run), then import. */
export default function ImportClients({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const send = async (dryRun: boolean) => {
    setBusy(true);
    const r = await fetch("/api/import/clients", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows, dryRun }) });
    setBusy(false);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(d.error ?? "Import failed"); return null; }
    return d;
  };

  const onFile = async (f: File | undefined) => {
    setPreview(null); setRows(null);
    if (!f) return;
    if (f.size > 5_000_000) { toast.error("File is over 5 MB"); return; }
    setFileName(f.name);
    const objs = rowsToObjects(parseCsv(await f.text()));
    if (objs.length === 0) { toast.error("No rows found under the header"); return; }
    if (objs.length > 2000) { toast.error("At most 2,000 rows per import; split the file"); return; }
    setRows(objs);
  };

  const runPreview = async () => { const d = await send(true); if (d) setPreview(d); };
  const runImport = async () => {
    const d = await send(false);
    if (!d) return;
    toast.success(`Imported: ${d.summary.create} new clients, ${d.summary.addContact} contacts added`);
    onDone(); onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card">
          <h2 className="text-base font-semibold">Import clients from CSV</h2>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-accent"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-5 space-y-4 text-sm">
          <p className="text-muted-foreground">
            One row per client. Needs a <b>Name</b> column. Optional: Website, Phone, Address, LinkedIn, Contact Name, Contact Email, Contact Phone, Contact Role.
            Clients that already exist (same name) aren&apos;t duplicated; their contact is added if it&apos;s new.
          </p>
          <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={(e) => onFile(e.target.files?.[0])} className="block text-sm" />
          {rows && !preview && (
            <button onClick={runPreview} disabled={busy} className="h-9 px-4 bg-primary text-white rounded-lg font-medium disabled:opacity-50">
              {busy ? "Checking…" : `Preview ${rows.length} rows from ${fileName}`}
            </button>
          )}
          {preview && (
            <>
              <div className="flex flex-wrap gap-3" data-testid="import-summary">
                <span className="px-2 py-1 rounded bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">{preview.summary.create} new clients</span>
                <span className="px-2 py-1 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">{preview.summary.addContact} contacts added</span>
                <span className="px-2 py-1 rounded bg-muted">{preview.summary.skip} skipped</span>
                <span className="px-2 py-1 rounded bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300">{preview.summary.error} errors</span>
              </div>
              <div className="border border-border rounded-lg max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 sticky top-0"><tr><th className="text-left px-3 py-2">Row</th><th className="text-left px-3 py-2">Client</th><th className="text-left px-3 py-2">What happens</th></tr></thead>
                  <tbody className="divide-y divide-border">
                    {preview.outcomes.map((o: any) => (
                      <tr key={o.row}><td className="px-3 py-1.5">{o.row}</td><td className="px-3 py-1.5">{o.name}</td><td className="px-3 py-1.5">{ACTION_LABEL[o.action]}{o.reason ? `: ${o.reason}` : ""}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end gap-2">
                <button onClick={onClose} className="h-9 px-4 border border-border rounded-lg hover:bg-accent">Cancel</button>
                <button onClick={runImport} disabled={busy || preview.summary.create + preview.summary.addContact === 0} className="h-9 px-4 bg-primary text-white rounded-lg font-medium disabled:opacity-50">
                  {busy ? "Importing…" : "Import"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
