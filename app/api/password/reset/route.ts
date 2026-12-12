import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { hashToken } from "@/lib/tokens";
import { resetInput } from "@/lib/validation";

export const POST = route(async (req) => {
  const body = await parseBody(req, resetInput);
  const hash = await bcrypt.hash(body.password, 12);
  const userId = await prisma.$transaction(async (tx) => {
    const t = await tx.passwordResetToken.findUnique({ where: { tokenHash: hashToken(body.token) }, include: { user: true } });
    if (!t || t.usedAt || t.expiresAt < new Date() || !t.user.active) {
      throw new HttpError(410, "This reset link is no longer valid. Request a new one.");
    }
    const claimed = await tx.passwordResetToken.updateMany({ where: { id: t.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw new HttpError(410, "This reset link has already been used.");
    await tx.user.update({ where: { id: t.userId }, data: { password: hash, sessionVersion: { increment: 1 } } });
    // Any other outstanding reset links for this user stop working too.
    await tx.passwordResetToken.updateMany({ where: { userId: t.userId, usedAt: null }, data: { usedAt: new Date() } });
    return t.userId;
  });
  await audit({ id: userId }, "password_reset", "User", userId, "Reset their password with a reset link");
  return json({ ok: true });
});
