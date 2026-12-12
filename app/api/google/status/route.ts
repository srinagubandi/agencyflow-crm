import { prisma } from "@/lib/db";
import { json, requireUser, route } from "@/lib/api";
import { googleConfigured, redirectUri } from "@/lib/google";

export const dynamic = "force-dynamic";

/** Whether Google sync is set up for this CRM, and whether the signed-in person has connected. */
export const GET = route(async (req) => {
  const user = await requireUser();
  const staff = user.role !== "PARTNER";
  const acct = staff ? await prisma.googleAccount.findUnique({ where: { userId: user.id }, select: { email: true, lastSyncAt: true, lastError: true, connectedAt: true } }) : null;
  return json({
    configured: googleConfigured(),
    available: staff,
    connected: !!acct,
    ...(acct ?? {}),
    // Admins need this to set up the Google client.
    ...(user.role === "ADMIN" ? { redirectUri: redirectUri(req.nextUrl.origin) } : {}),
  });
});
