import { prisma } from "@/lib/db";
import { assertStaffUser, findScopedDeal, json, parseBody, requireRole, requireUser, route } from "@/lib/api";
import { taskCreate } from "@/lib/validation";
import { notify } from "@/lib/notify";

export const GET = route(async () => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const where = user.role === "ADMIN" ? {} : { OR: [{ assigneeId: user.id }, { createdById: user.id }] };
  const tasks = await prisma.task.findMany({
    where,
    include: {
      assignee: { select: { id: true, name: true } },
      deal: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return json(tasks);
});

export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const body = await parseBody(req, taskCreate);
  if (body.dealId) await findScopedDeal(user, body.dealId);
  const assigneeId = body.assigneeId ?? user.id;
  if (assigneeId !== user.id) await assertStaffUser(assigneeId);
  const task = await prisma.task.create({
    data: {
      title: body.title,
      description: body.description ?? null,
      priority: body.priority,
      dueDate: body.dueDate ?? null,
      dealId: body.dealId ?? null,
      assigneeId,
      createdById: user.id,
    },
    include: { assignee: { select: { id: true, name: true } } },
  });
  if (assigneeId !== user.id) {
    await notify([assigneeId], { title: `New task from ${user.name ?? "a teammate"}: ${task.title}`, link: "/dashboard/tasks", email: true });
  }
  return json(task, 201);
});
