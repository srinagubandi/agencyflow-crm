"use client";
import { useEffect, useState } from "react";

export type StageSetting = { stage: string; label: string; probability: number; hidden: boolean };
export type FieldDef = { id: string; entity: "CLIENT" | "CONTACT" | "DEAL"; key: string; label: string; type: "TEXT" | "NUMBER" | "DATE" | "SELECT" | "CHECKBOX"; options: string[]; required: boolean };
export type CrmConfig = { stages: StageSetting[]; customFields: FieldDef[] };

const DEFAULT: CrmConfig = {
  stages: [["LEAD", "Lead", 10], ["QUALIFIED", "Qualified", 25], ["PROPOSAL", "Proposal", 50], ["NEGOTIATION", "Negotiation", 75], ["WON", "Won", 100], ["LOST", "Lost", 0]]
    .map(([stage, label, probability]) => ({ stage: stage as string, label: label as string, probability: probability as number, hidden: false })),
  customFields: [],
};

let cache: Promise<CrmConfig> | null = null;
const load = () => (cache ??= fetch("/api/config").then((r) => (r.ok ? r.json() : DEFAULT)).catch(() => DEFAULT));

/** Call after changing stages or custom fields so open pages pick them up. */
export function refreshCrmConfig() {
  cache = null;
  window.dispatchEvent(new Event("crm-config-changed"));
}

/** Stage names/probabilities and custom field definitions for this agency. */
export function useCrmConfig(): CrmConfig & { stageLabel: (s: string) => string; ready: boolean } {
  const [cfg, setCfg] = useState<CrmConfig>(DEFAULT);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    const update = () => load().then((v) => { if (alive) { setCfg(v); setReady(true); } });
    update();
    window.addEventListener("crm-config-changed", update);
    return () => { alive = false; window.removeEventListener("crm-config-changed", update); };
  }, []);
  const stageLabel = (s: string) => cfg.stages.find((x) => x.stage === s)?.label ?? s.charAt(0) + s.slice(1).toLowerCase();
  return { ...cfg, stageLabel, ready };
}
