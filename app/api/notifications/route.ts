import { prisma } from "@/lib/db";
import { json, parseBody, requireUser, route } from "@/lib/api";
import { notify } from "@/lib/notify";
import { notificationsRead } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Adds one "due today/overdue" reminder per open task, at most once per task per day. */
async function remindDueTasks(userId: string) {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const due = await prisma.task.findMany({
    where: { assigneeId: userId, completed: false, dueDate: { lte: endOfToday } },
    select: { id: true, title: true, dueDate: true },
    take: 50,
  });
  const day = new Date().toISOString().slice(0, 10);
  for (const t of due) {
    const overdue = t.dueDate! < new Date(new Date().setHours(0, 0, 0, 0));
    await notify([userId], { title: `${overdue ? "Overdue" : "Due today"}: ${t.title}`, link: "/dashboard/tasks", dedupeKey: `due:${t.id}:${day}` });
  }
}

export const GET = route(async () => {
  const user = await requireUser();
  if (user.role !== "PARTNER") await remindDueTasks(user.id);
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return json({ items, unread });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const body = await parseBody(req, notificationsRead);
  const where = body.all ? { userId: user.id, readAt: null } : { userId: user.id, id: { in: body.ids ?? [] }, readAt: null };
  const res = await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
  return json({ marked: res.count });
});
