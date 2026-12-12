import { prisma } from "@/lib/db";

/** id null = someone without an account (e.g. a client answering a proposal link). */
type Actor = { id: string | null; name?: string | null } | null;

// Never copied into the log, whatever route passes them in.
const SECRET_KEYS = new Set(["password", "passwordHash", "hashedPassword", "token", "tokenHash", "logoData", "secret", "keyHash"]);

const norm = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : v === undefined ? null : v);

/**
 * Field-by-field changes between two versions of a record, limited to `keys`
 * when given. Returns { field: [before, after] } for fields that differ.
 */
export function diff(before: Record<string, any> | null, after: Record<string, any> | null, keys?: string[]) {
  const out: Record<string, [unknown, unknown]> = {};
  const fields = keys ?? Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]));
  for (const k of fields) {
    if (SECRET_KEYS.has(k) || k === "updatedAt" || k === "createdAt") continue;
    const a = norm(before?.[k]);
    const b = norm(after?.[k]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = [a, b];
  }
  return out;
}

/**
 * Records an audit entry. Never throws: a logging failure must not undo or
 * block the change it describes.
 */
export async function audit(actor: Actor, action: string, entity: string, entityId: string | null, summary: string, changes?: Record<string, unknown> | null) {
  try {
    let actorName = actor?.name ?? null;
    if (actor?.id && !actorName) actorName = (await prisma.user.findUnique({ where: { id: actor.id! }, select: { name: true, email: true } }))?.name ?? null;
    const clean = changes ? Object.fromEntries(Object.entries(changes).filter(([k]) => !SECRET_KEYS.has(k))) : null;
    await prisma.auditLog.create({
      data: {
        actorId: actor?.id || null, actorName, action, entity, entityId, summary: summary.slice(0, 500),
        changes: clean && Object.keys(clean).length ? (clean as any) : undefined,
      },
    });
  } catch (e) {
    console.error("audit log write failed", e);
  }
}
