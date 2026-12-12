import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { settingsUpdate } from "@/lib/validation";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireUser();
  return json(await getSettings());
});

export const PUT = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, settingsUpdate);
  const before = await getSettings();
  await prisma.appSettings.upsert({ where: { id: "app" }, update: body, create: { id: "app", ...body } });
  const what = [body.agencyName !== undefined && body.agencyName !== before.agencyName ? `name to "${body.agencyName}"` : null, body.logoData !== undefined && body.logoData !== before.logoData ? (body.logoData ? "logo" : "removed logo") : null].filter(Boolean);
  if (what.length) await audit(user, "update", "Settings", "app", `Changed ${what.join(" and ")}`, body.agencyName !== undefined ? { agencyName: [before.agencyName, body.agencyName] } : null);
  return json(await getSettings());
});
