import { prisma } from "@/lib/db";
import { json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { settingsUpdate } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  await requireUser();
  return json(await getSettings());
});

export const PUT = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, settingsUpdate);
  await prisma.appSettings.upsert({ where: { id: "app" }, update: body, create: { id: "app", ...body } });
  return json(await getSettings());
});
