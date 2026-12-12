import { prisma } from "@/lib/db";
import { json, requireRole, requireUser, route } from "@/lib/api";

export const GET = route(async () => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  const users = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "SALES_REP"] } },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
  return json(users);
});
