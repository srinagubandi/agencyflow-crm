import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { needsSetup } from "@/lib/settings";
import { setupInput } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = route(async () => json({ needsSetup: await needsSetup() }));

/** First-run setup: only works while the database has no users at all. */
export const POST = route(async (req) => {
  const body = await parseBody(req, setupInput);
  const hash = await bcrypt.hash(body.password, 12);
  const user = await prisma.$transaction(async (tx) => {
    // Serialize concurrent setup attempts so only one admin can ever be created this way.
    await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock(727274)");
    if ((await tx.user.count()) > 0) throw new HttpError(409, "Setup has already been completed");
    await tx.appSettings.upsert({
      where: { id: "app" },
      update: { agencyName: body.agencyName },
      create: { id: "app", agencyName: body.agencyName },
    });
    return tx.user.create({
      data: { name: body.name, email: body.email, password: hash, role: "ADMIN" },
      select: { id: true, email: true },
    });
  });
  await audit({ id: user.id, name: body.name }, "setup", "Settings", "app", `Set up this CRM for ${body.agencyName}`);
  return json(user, 201);
});
