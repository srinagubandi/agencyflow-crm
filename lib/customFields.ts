import { CustomField } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/api";

export type Entity = "CLIENT" | "CONTACT" | "DEAL";

export function activeFields(entity: Entity) {
  return prisma.customField.findMany({ where: { entity, archived: false }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
}

function coerce(f: CustomField, raw: unknown): unknown {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")) return null;
  switch (f.type) {
    case "TEXT": {
      const s = String(raw).trim();
      if (s.length > 2000) throw new HttpError(400, `${f.label}: at most 2,000 characters`);
      return s;
    }
    case "NUMBER": {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[$,\s]/g, ""));
      if (!Number.isFinite(n)) throw new HttpError(400, `${f.label}: must be a number`);
      return n;
    }
    case "DATE": {
      const s = String(raw).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s + "T00:00:00Z"))) throw new HttpError(400, `${f.label}: must be a date (YYYY-MM-DD)`);
      return s;
    }
    case "SELECT": {
      const s = String(raw).trim();
      const hit = f.options.find((o) => o.toLowerCase() === s.toLowerCase());
      if (!hit) throw new HttpError(400, `${f.label}: must be one of ${f.options.join(", ")}`);
      return hit;
    }
    case "CHECKBOX": {
      if (typeof raw === "boolean") return raw;
      const s = String(raw).trim().toLowerCase();
      if (["true", "yes", "1", "y"].includes(s)) return true;
      if (["false", "no", "0", "n"].includes(s)) return false;
      throw new HttpError(400, `${f.label}: must be yes or no`);
    }
  }
}

/**
 * Validates submitted custom field values against the agency's definitions.
 * Unknown keys are dropped. On update, values are merged into `existing`, and
 * values of archived fields are kept untouched. Required fields are enforced
 * on create, and on update only when the field is sent.
 */
export async function cleanCustomFields(entity: Entity, input: unknown, existing?: unknown): Promise<Record<string, unknown> | undefined> {
  if (input === undefined && existing !== undefined) return undefined; // nothing sent on update
  if (input !== undefined && input !== null && (typeof input !== "object" || Array.isArray(input))) throw new HttpError(400, "customFields must be an object");
  const fields = await activeFields(entity);
  const given = (input ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = existing && typeof existing === "object" ? { ...(existing as Record<string, unknown>) } : {};
  for (const f of fields) {
    const sent = Object.prototype.hasOwnProperty.call(given, f.key);
    if (!sent) {
      if (existing === undefined && f.required) throw new HttpError(400, `${f.label} is required`);
      continue;
    }
    const v = coerce(f, given[f.key]);
    if (v === null) {
      if (f.required) throw new HttpError(400, `${f.label} is required`);
      delete out[f.key];
    } else out[f.key] = v;
  }
  return out;
}

/** A field key from a label: "Practice size" -> "practice_size". */
export function keyFromLabel(label: string) {
  return label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "field";
}
