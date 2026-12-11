import { prisma } from "@/lib/db";
import { json, requireUser, route } from "@/lib/api";
import { getStages } from "@/lib/stages";

export const dynamic = "force-dynamic";

/** Pipeline stages and custom field definitions for forms and boards (any signed-in user). */
export const GET = route(async () => {
  await requireUser();
  const [stages, customFields] = await Promise.all([
    getStages(),
    prisma.customField.findMany({
      where: { archived: false },
      select: { id: true, entity: true, key: true, label: true, type: true, options: true, required: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
  ]);
  return json({ stages, customFields });
});
