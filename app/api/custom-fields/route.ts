import { prisma } from "@/lib/db";
import { HttpError, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { customFieldCreate } from "@/lib/validation";
import { keyFromLabel } from "@/lib/customFields";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/** All custom fields, including archived ones (admin). */
export const GET = route(async () => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  return json(await prisma.customField.findMany({ orderBy: [{ entity: "asc" }, { archived: "asc" }, { position: "asc" }, { createdAt: "asc" }] }));
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, customFieldCreate);
  const count = await prisma.customField.count({ where: { entity: body.entity, archived: false } });
  if (count >= 30) throw new HttpError(400, "At most 30 custom fields per record type");
  // Keys are permanent (stored values point at them), so a clashing label gets a numbered key.
  const base = keyFromLabel(body.label);
  let key = base;
  for (let i = 2; await prisma.customField.findUnique({ where: { entity_key: { entity: body.entity, key } } }); i++) key = `${base}_${i}`;
  const options = Array.from(new Set(body.type === "SELECT" ? body.options : []));
  const field = await prisma.customField.create({ data: { ...body, options, key, position: count } });
  await audit(user, "create", "CustomField", field.id, `Added ${field.entity.toLowerCase()} field "${field.label}" (${field.type.toLowerCase()})`);
  return json(field, 201);
});
