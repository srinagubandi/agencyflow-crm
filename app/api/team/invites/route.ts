import { withCommissionDefaults } from "@/lib/commissions";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { HttpError, json, parseBody, requireRole, requireUser, route, requireBrowserSession } from "@/lib/api";
import { issueInviteLink } from "@/lib/team";
import { newToken } from "@/lib/tokens";
import { inviteCreate } from "@/lib/validation";

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  requireBrowserSession(user); // an API key can't add, change or reset people
  const body = await parseBody(req, inviteCreate);

  const existing = await prisma.user.findFirst({ where: { email: { equals: body.email, mode: "insensitive" } } });
  if (existing) throw new HttpError(409, "Someone with this email already has an account");

  let partnerId: string | null = null;
  if (body.role === "PARTNER") {
    if (body.partnerId) {
      const partner = await prisma.partner.findUnique({ where: { id: body.partnerId } });
      if (!partner) throw new HttpError(400, "Partner not found");
      if (partner.userId) throw new HttpError(409, "This partner already has a login");
      partnerId = partner.id;
    } else {
      const emailTaken = await prisma.partner.findUnique({ where: { email: body.email } });
      const partner = await prisma.partner.create({ data: { name: body.partnerName!, email: emailTaken ? null : body.email, ...withCommissionDefaults({}) } });
      partnerId = partner.id;
    }
  }

  // Only one pending invite per email: older ones stop working.
  await prisma.invite.updateMany({ where: { email: body.email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });

  const invite = await prisma.invite.create({
    data: {
      email: body.email,
      name: body.name ?? null,
      role: body.role,
      partnerId,
      tokenHash: newToken().tokenHash, // replaced right away by issueInviteLink
      expiresAt: new Date(),
      invitedById: user.id,
    },
  });
  const sent = await issueInviteLink(invite.id, req.nextUrl.origin);
  await audit(user, "invite", "User", null, `Invited ${invite.email} as ${invite.role.toLowerCase().replace("_", " ")}`);
  return json({ id: invite.id, email: invite.email, role: invite.role, ...sent }, 201);
});
