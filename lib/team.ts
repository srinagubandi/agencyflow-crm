import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { appUrl, INVITE_TTL, newToken } from "@/lib/tokens";

const ROLE_LABEL: Record<string, string> = { ADMIN: "an admin", SALES_REP: "a sales rep", PARTNER: "a referral partner" };

/** Issues a fresh invite link (any older pending link for the invite stops working) and emails it if email is set up. */
export async function issueInviteLink(inviteId: string, origin?: string) {
  const { token, tokenHash } = newToken();
  const invite = await prisma.invite.update({
    where: { id: inviteId },
    data: { tokenHash, expiresAt: new Date(Date.now() + INVITE_TTL), revokedAt: null },
    include: { invitedBy: { select: { name: true } } },
  });
  const link = appUrl(`/invite/${token}`, origin);
  const { agencyName } = await getSettings();
  const emailed = await sendEmail({
    to: invite.email,
    subject: `You're invited to ${agencyName}'s CRM`,
    text: `${invite.invitedBy.name ?? "An admin"} invited you to join ${agencyName}'s CRM as ${ROLE_LABEL[invite.role]}.\n\nSet your password here (link expires in 7 days):\n${link}\n`,
  });
  return { link, emailed, expiresAt: invite.expiresAt };
}
