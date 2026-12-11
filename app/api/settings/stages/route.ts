import { prisma } from "@/lib/db";
import { HttpError, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { stageConfigUpdate } from "@/lib/validation";
import { getStages, mergeStageConfig } from "@/lib/stages";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * Renames stages, sets their default win probability and turns middle stages
 * off. Lead, Won and Lost always stay on, and Won/Lost are fixed at 100%/0%.
 * With applyToOpenDeals, open deals take the new probability of their stage.
 */
export const PUT = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, stageConfigUpdate);
  const before = await getStages();
  const next = mergeStageConfig(body.stages);
  const labels = next.filter((s) => !s.hidden).map((s) => s.label.toLowerCase());
  if (new Set(labels).size !== labels.length) throw new HttpError(400, "Two stages can't have the same name");

  // A stage that still has deals can't be turned off; move them first.
  for (const s of next) {
    if (s.hidden && !before.find((b) => b.stage === s.stage)!.hidden) {
      const n = await prisma.deal.count({ where: { stage: s.stage as any } });
      if (n > 0) throw new HttpError(400, `${n} deal(s) are still in ${s.label}. Move them before turning it off.`);
    }
  }
  const stageConfig = Object.fromEntries(next.map((s) => [s.stage, { label: s.label, probability: s.probability, hidden: s.hidden }]));
  await prisma.appSettings.upsert({ where: { id: "app" }, update: { stageConfig }, create: { id: "app", stageConfig } });

  let updatedDeals = 0;
  if (body.applyToOpenDeals) {
    for (const s of next.filter((x) => !["WON", "LOST"].includes(x.stage))) {
      updatedDeals += (await prisma.deal.updateMany({ where: { stage: s.stage as any, probability: { not: s.probability } }, data: { probability: s.probability } })).count;
    }
  }
  const changes: Record<string, unknown> = {};
  for (const s of next) {
    const b = before.find((x) => x.stage === s.stage)!;
    if (b.label !== s.label || b.probability !== s.probability || b.hidden !== s.hidden) changes[s.stage] = [b, s].map(({ label, probability, hidden }) => ({ label, probability, hidden }));
  }
  if (Object.keys(changes).length || updatedDeals) {
    await audit(user, "update", "Settings", "stages", `Changed pipeline stages${updatedDeals ? `; updated ${updatedDeals} open deal(s)` : ""}`, changes);
  }
  return json({ stages: next, updatedDeals });
});
