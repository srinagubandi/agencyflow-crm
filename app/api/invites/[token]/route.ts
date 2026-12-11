import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { getSettings } from "@/lib/settings";
import { hashToken } from "@/lib/tokens";
import { inviteAccept } from "@/lib/validation";

type Ctx = { params: { token: string } };

async function validInvite(token: string) {
  const invite = await prisma.invite.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt < new Date()) {
    throw new HttpError(410, "This invite link is no longer valid. Ask your admin for a new one.");
  }
  return invite;
}

export const GET = route<Ctx>(async (_req, { params }) => {
  const invite = await validInvite(params.token);
  const { agencyName } = await getSettings();
  return json({ email: invite.email, name: invite.name, role: invite.role, agencyName });
});

export const POST = route<Ctx>(async (req, { params }) => {
  const body = await parseBody(req, inviteAccept);
  const hash = await bcrypt.hash(body.password, 12);
  const user = await prisma.$transaction(async (tx) => {
    // Re-check inside the transaction and claim the invite atomically,
    // so the same link can't create two accounts.
    const invite = await tx.invite.findUnique({ where: { tokenHash: hashToken(params.token) } });
    if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt < new Date()) {
      throw new HttpError(410, "This invite link is no longer valid. Ask your admin for a new one.");
    }
    const claimed = await tx.invite.updateMany({ where: { id: invite.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
    if (claimed.count !== 1) throw new HttpError(410, "This invite link has already been used.");
    const taken = await tx.user.findFirst({ where: { email: { equals: invite.email, mode: "insensitive" } } });
    if (taken) throw new HttpError(409, "An account with this email already exists. Try signing in.");
    const created = await tx.user.create({
      data: { name: body.name, email: invite.email, password: hash, role: invite.role },
      select: { id: true, email: true, role: true },
    });
    if (invite.role === "PARTNER" && invite.partnerId) {
      const linked = await tx.partner.updateMany({ where: { id: invite.partnerId, userId: null }, data: { userId: created.id } });
      if (linked.count !== 1) throw new HttpError(409, "This partner already has a login.");
    }
    return created;
  });
  await audit({ id: user.id, name: body.name }, "join", "User", user.id, `${user.email} accepted their invite (${user.role.toLowerCase().replace("_", " ")})`);
  return json(user, 201);
});
