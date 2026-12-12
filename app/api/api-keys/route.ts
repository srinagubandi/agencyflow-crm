import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { HttpError, json, parseBody, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { apiKeyCreate } from "@/lib/validation";
import { hashToken } from "@/lib/tokens";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const prefix = () => Array.from(randomBytes(8), (b) => ALNUM[b % ALNUM.length]).join("");

export const GET = route(async () => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const keys = await prisma.apiKey.findMany({
    select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true, user: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
  });
  return json(keys);
});

/** Creates a key. The full key is returned once and never again; only its hash is kept. */
export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user);
  const { name } = await parseBody(req, apiKeyCreate);
  if ((await prisma.apiKey.count({ where: { revokedAt: null } })) >= 20) throw new HttpError(400, "At most 20 active keys; revoke one first");
  const p = prefix();
  const token = `crm_${p}_${randomBytes(32).toString("base64url")}`;
  const key = await prisma.apiKey.create({ data: { name, prefix: p, keyHash: hashToken(token), userId: user.id } });
  await audit(user, "create", "ApiKey", key.id, `Created API key "${name}" (crm_${p}_…)`);
  return json({ id: key.id, name, prefix: p, token }, 201);
});
