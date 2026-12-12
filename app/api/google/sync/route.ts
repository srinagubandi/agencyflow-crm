import { prisma } from "@/lib/db";
import { json, requireBrowserSession, requireRole, requireUser, route } from "@/lib/api";
import { googleConfigured, syncUser } from "@/lib/google";

export const dynamic = "force-dynamic";
const AUTO_EVERY = 15 * 60 * 1000;

/** Syncs the signed-in person's Gmail and Calendar. With ?auto=1 it only runs if the last sync is over 15 minutes old. */
export const POST = route(async (req) => {
  const user = await requireUser();
  requireRole(user, "ADMIN", "SALES_REP");
  requireBrowserSession(user);
  const acct = googleConfigured() ? await prisma.googleAccount.findUnique({ where: { userId: user.id } }) : null;
  if (!acct) return json({ skipped: "not connected" });
  if (req.nextUrl.searchParams.get("auto") === "1") {
    if (acct.lastError || (acct.lastSyncAt && Date.now() - acct.lastSyncAt.getTime() < AUTO_EVERY)) return json({ skipped: "recent" });
    // Claim the slot so two tabs don't sync at once.
    const { count } = await prisma.googleAccount.updateMany({ where: { id: acct.id, lastSyncAt: acct.lastSyncAt }, data: { lastSyncAt: acct.lastSyncAt ?? new Date(0) } });
    if (!count) return json({ skipped: "running" });
  }
  return json(await syncUser(user.id));
});
