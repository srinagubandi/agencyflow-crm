import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { HttpError, json, notFound, requireRole, requireUser, route, requireBrowserSession } from "@/lib/api";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { appUrl, newToken, RESET_TTL_ADMIN } from "@/lib/tokens";

type Ctx = { params: { id: string } };

/** Admin creates a password-reset link for a user (to send to them, or emailed if set up). */
export const POST = route<Ctx>(async (req, { params }) => {
  const admin = await requireUser();
  requireRole(admin, "ADMIN");
  requireBrowserSession(admin); // an API key can't add, change or reset people
  const target = await prisma.user.findUnique({ where: { id: params.id } });
  if (!target || !target.email) throw notFound();
  if (!target.active) throw new HttpError(400, "Reactivate this user first");
  const { token, tokenHash } = newToken();
  await prisma.passwordResetToken.create({
    data: { userId: target.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TTL_ADMIN) },
  });
  const link = appUrl(`/reset-password/${token}`, req.nextUrl.origin);
  const { agencyName } = await getSettings();
  const emailed = await sendEmail({
    to: target.email,
    subject: `Reset your ${agencyName} CRM password`,
    text: `An admin created a password reset link for you. It expires in 24 hours:\n${link}\n`,
  });
  await audit(admin, "reset_link", "User", target.id, `Created a password reset link for ${target.email}`);
  return json({ link, emailed });
});
