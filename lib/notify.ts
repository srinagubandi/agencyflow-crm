import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { appUrl } from "@/lib/tokens";

export type Notice = { title: string; body?: string; link?: string; dedupeKey?: string; email?: boolean };

/**
 * Records an in-app notification for each user and, when `email` is set and email
 * is configured, emails it too. Never throws: a notification problem must not
 * break the action that caused it.
 */
export async function notify(userIds: string[], n: Notice) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (ids.length === 0) return;
  try {
    const users = await prisma.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true, email: true } });
    const { agencyName } = n.email ? await getSettings() : { agencyName: "" };
    for (const u of users) {
      const key = n.dedupeKey ? `${n.dedupeKey}:${u.id}` : null;
      if (key && (await prisma.notification.findUnique({ where: { dedupeKey: key } }))) continue;
      await prisma.notification.create({
        data: { userId: u.id, title: n.title, body: n.body ?? null, link: n.link ?? null, dedupeKey: key },
      });
      if (n.email && u.email) {
        await sendEmail({
          to: u.email,
          subject: `${agencyName}: ${n.title}`,
          text: `${n.title}\n\n${n.body ?? ""}\n\n${n.link ? appUrl(n.link) : ""}`.trim(),
        });
      }
    }
  } catch (e) {
    console.error("notify failed", e);
  }
}

export async function adminIds() {
  return (await prisma.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true } })).map((u) => u.id);
}

/** The login (if any) for a partner company. */
export async function partnerUserId(partnerId: string | null | undefined) {
  if (!partnerId) return null;
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { userId: true } });
  return p?.userId ?? null;
}
