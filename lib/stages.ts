import { prisma } from "@/lib/db";
import { DEAL_STAGES, STAGE_PROBABILITY } from "@/lib/utils";

export type StageSetting = { stage: string; label: string; probability: number; hidden: boolean };

const DEFAULT_LABEL: Record<string, string> = { LEAD: "Lead", QUALIFIED: "Qualified", PROPOSAL: "Proposal", NEGOTIATION: "Negotiation", WON: "Won", LOST: "Lost" };
/** Stages every copy needs: new deals start in Lead, and Won/Lost drive commissions and reports. */
export const FIXED_STAGES = ["LEAD", "WON", "LOST"];

export function mergeStageConfig(raw: unknown): StageSetting[] {
  const cfg = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  return DEAL_STAGES.map((stage) => {
    const c = cfg[stage] ?? {};
    const probability = stage === "WON" ? 100 : stage === "LOST" ? 0 : Number.isInteger(c.probability) ? c.probability : STAGE_PROBABILITY[stage];
    return {
      stage,
      label: typeof c.label === "string" && c.label.trim() ? c.label.trim() : DEFAULT_LABEL[stage],
      probability,
      hidden: FIXED_STAGES.includes(stage) ? false : !!c.hidden,
    };
  });
}

export async function getStages(): Promise<StageSetting[]> {
  const s = await prisma.appSettings.findUnique({ where: { id: "app" }, select: { stageConfig: true } });
  return mergeStageConfig(s?.stageConfig);
}

export async function stageProbability(stage: string) {
  return (await getStages()).find((s) => s.stage === stage)?.probability ?? STAGE_PROBABILITY[stage] ?? 10;
}
