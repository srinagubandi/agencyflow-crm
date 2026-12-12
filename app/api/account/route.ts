import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { HttpError, json, parseBody, requireUser, route, requireBrowserSession } from "@/lib/api";
import { accountUpdate } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const user = await requireUser();
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true, name: true, email: true, role: true } });
  return json(me);
});

export const PUT = route(async (req) => {
  const user = await requireUser();
  requireBrowserSession(user);
  const body = await parseBody(req, accountUpdate);
  const data: { name?: string; password?: string; sessionVersion?: { increment: number } } = {};
  if (body.name) data.name = body.name;
  if (body.newPassword) {
    const me = await prisma.user.findUnique({ where: { id: user.id } });
    if (!me?.password || !(await bcrypt.compare(body.currentPassword ?? "", me.password))) {
      throw new HttpError(400, "Current password is incorrect");
    }
    data.password = await bcrypt.hash(body.newPassword, 12);
    data.sessionVersion = { increment: 1 }; // signs out every session, this one included
  }
  const me = await prisma.user.update({ where: { id: user.id }, data, select: { id: true, name: true, email: true, role: true } });
  if (data.password) await audit(user, "password_change", "User", user.id, "Changed their own password");
  if (data.name && data.name !== user.name) await audit(user, "update", "User", user.id, `Renamed themselves to ${data.name}`);
  return json(me);
});
