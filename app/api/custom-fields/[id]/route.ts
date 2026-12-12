import { prisma } from "@/lib/db";
import { HttpError, json, notFound, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { customFieldUpdate } from "@/lib/validation";
import { audit, diff } from "@/lib/audit";

type Ctx = { params: { id: string } };

/**
 * Edits a field's label, options, required flag or order, or archives it.
 * The type and key never change, so values already saved stay valid.
 * Archiving hides the field but keeps the values on each record.
 */
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const body = await parseBody(req, customFieldUpdate);
  const before = await prisma.customField.findUnique({ where: { id: params.id } });
  if (!before) throw notFound();
  const data: any = { ...body };
  if (body.options) {
    if (before.type !== "SELECT") throw new HttpError(400, "Only dropdown fields have options");
    data.options = Array.from(new Set(body.options));
    if (data.options.length === 0) throw new HttpError(400, "A dropdown needs at least one option");
  }
  const field = await prisma.customField.update({ where: { id: params.id }, data });
  const changes = diff(before, field, Object.keys(data));
  if (Object.keys(changes).length) {
    const verb = body.archived === true ? "Archived" : body.archived === false ? "Restored" : "Edited";
    await audit(user, "update", "CustomField", field.id, `${verb} ${field.entity.toLowerCase()} field "${field.label}"`, changes);
  }
  return json(field);
});
