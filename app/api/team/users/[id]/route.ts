import { prisma } from "@/lib/db";
import { HttpError, json, notFound, parseBody, requireRole, requireUser, route, requireBrowserSession } from "@/lib/api";
import { userUpdate } from "@/lib/validation";
import { audit, diff } from "@/lib/audit";

type Ctx = { params: { id: string } };

export const PUT = route<Ctx>(async (req, { params }) => {
  const admin = await requireUser();
  requireRole(admin, "ADMIN");
  requireBrowserSession(admin); // an API key can't add, change or reset people
  const body = await parseBody(req, userUpdate);
  const target = await prisma.user.findUnique({ where: { id: params.id } });
  if (!target) throw notFound();

  if (target.id === admin.id && (body.active === false || (body.role && body.role !== "ADMIN"))) {
    throw new HttpError(400, "You can't remove your own admin access");
  }
  if (target.role === "PARTNER" && body.role) {
    throw new HttpError(400, "Partner logins can't be changed to staff; invite the person as staff instead");
  }
  const losingAdmin = target.role === "ADMIN" && target.active && (body.active === false || (body.role && body.role !== "ADMIN"));
  if (losingAdmin) {
    const admins = await prisma.user.count({ where: { role: "ADMIN", active: true } });
    if (admins <= 1) throw new HttpError(400, "There must be at least one active admin");
  }

  const user = await prisma.user.update({
    where: { id: target.id },
    data: body,
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  const changes = diff(target, user, Object.keys(body));
  if (Object.keys(changes).length) await audit(admin, "update", "User", user.id, `Changed ${user.name ?? user.email}: ${Object.keys(changes).join(", ")}`, changes);
  return json(user);
});
