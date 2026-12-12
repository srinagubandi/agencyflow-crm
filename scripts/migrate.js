// Applies database migrations on startup.
//
// The production database was originally created with `prisma db push`, so it has
// the tables but no migration history. On the first run we mark the baseline
// migration (0_init) as already applied, then let `prisma migrate deploy` apply
// anything newer. Fresh databases simply get every migration.
const { execSync } = require("child_process");
const { PrismaClient } = require("@prisma/client");

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

async function main() {
  const prisma = new PrismaClient();
  try {
    const [{ has_history }] = await prisma.$queryRaw`
      SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS has_history`;
    const [{ has_tables }] = await prisma.$queryRaw`
      SELECT to_regclass('public."User"') IS NOT NULL AS has_tables`;
    if (!has_history && has_tables) {
      console.log("Existing database without migration history: marking 0_init as applied.");
      run("npx prisma migrate resolve --applied 0_init");
    }
  } finally {
    await prisma.$disconnect();
  }
  run("npx prisma migrate deploy");
}

main().catch((e) => {
  console.error("Migration failed:", e);
  process.exit(1);
});
