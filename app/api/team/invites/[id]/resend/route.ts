import { prisma } from "@/lib/db";
import { json, notFound, requireRole, requireUser, route } from "@/lib/api";
import { issueInviteLink } from "@/lib/team";

type Ctx = { params: { id: string } };

export const POST = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN");
  const invite = await prisma.invite.findFirst({ where: { id: params.id, acceptedAt: null } });
  if (!invite) throw notFound();
  return json(await issueInviteLink(invite.id, req.nextUrl.origin));
});
