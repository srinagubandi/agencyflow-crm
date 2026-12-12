import { prisma } from "@/lib/db";
import { json, parseBody, route } from "@/lib/api";
import { emailEnabled, sendEmail } from "@/lib/email";
import { allow } from "@/lib/rateLimit";
import { getSettings } from "@/lib/settings";
import { appUrl, newToken, RESET_TTL_SELF } from "@/lib/tokens";
import { forgotInput } from "@/lib/validation";

/** Always answers the same way, so it can't be used to find out who has an account. */
export const POST = route(async (req) => {
  const { email } = await parseBody(req, forgotInput);
  const enabled = emailEnabled();
  if (enabled && allow(`forgot:${email}`, 3, 60 * 60 * 1000)) {
    const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, active: true } });
    if (user?.email) {
      const { token, tokenHash } = newToken();
      await prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + RESET_TTL_SELF) } });
      const { agencyName } = await getSettings();
      await sendEmail({
        to: user.email,
        subject: `Reset your ${agencyName} CRM password`,
        text: `Someone asked to reset your password. If it was you, use this link within 1 hour:\n${appUrl(`/reset-password/${token}`, req.nextUrl.origin)}\n\nIf it wasn't you, ignore this email.`,
      });
    }
  }
  return json({ ok: true, emailEnabled: enabled });
});
