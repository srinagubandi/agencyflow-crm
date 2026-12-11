import { prisma } from "@/lib/db";
import { json, requireRole, requireUser, route } from "@/lib/api";
import { emailEnabled } from "@/lib/email";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const [users, invites] = await Promise.all([
    prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, active: true, createdAt: true, partner: { select: { id: true, name: true } } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    prisma.invite.findMany({
      where: { acceptedAt: null, revokedAt: null },
      select: { id: true, email: true, name: true, role: true, expiresAt: true, createdAt: true, partner: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return json({ users, invites, emailEnabled: emailEnabled(), currentUserId: user.id });
});
