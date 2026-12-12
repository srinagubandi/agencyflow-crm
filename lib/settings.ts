import { prisma } from "@/lib/db";

export type PublicSettings = { agencyName: string; logoData: string | null };

export async function getSettings(): Promise<PublicSettings> {
  const s = await prisma.appSettings.findUnique({ where: { id: "app" } });
  return { agencyName: s?.agencyName ?? "CRM", logoData: s?.logoData ?? null };
}

/** True until the first user exists; only then is the public setup screen available. */
export async function needsSetup() {
  return (await prisma.user.count()) === 0;
}
