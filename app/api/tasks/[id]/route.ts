import { prisma } from "@/lib/db";
import { assertStaffUser, findScopedDeal, forbidden, json, notFound, parseBody, requireRole, requireUser, route, SessionUser } from "@/lib/api";
import { taskUpdate } from "@/lib/validation";

type Ctx = { params: { id: string } };

/** Admins can change any task; reps only tasks assigned to or created by them. */
async function loadEditable(user: SessionUser, id: string) {
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) throw notFound();
  if (user.role !== "ADMIN" && task.assigneeId !== user.id && task.createdById !== user.id) throw notFound();
  return task;
}

export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  await loadEditable(user, params.id);
  const body = await parseBody(req, taskUpdate);
  if (body.dealId) await findScopedDeal(user, body.dealId);
  if (body.assigneeId) await assertStaffUser(body.assigneeId);
  const data: any = { ...body };
  if (body.assigneeId === null) delete data.assigneeId; // assignee is required
  const task = await prisma.task.update({ where: { id: params.id }, data });
  return json(task);
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const task = await loadEditable(user, params.id);
  if (user.role !== "ADMIN" && task.createdById !== user.id) throw forbidden();
  await prisma.task.delete({ where: { id: params.id } });
  return json({ success: true });
});
