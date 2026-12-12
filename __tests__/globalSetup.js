// Route tests run against a real, disposable Postgres database.
// Set TEST_DATABASE_URL (e.g. postgresql://postgres:postgres@localhost:5432/crm_test).
// The database is wiped and rebuilt from prisma/migrations, which also proves the
// migrations produce a working schema.
const { execSync } = require("child_process");

module.exports = async () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set; refusing to run tests against DATABASE_URL.");
  if (!/test/i.test(url)) throw new Error("TEST_DATABASE_URL must point at a database whose name contains 'test'.");
  process.env.DATABASE_URL = url;
  execSync("npx prisma migrate reset --force --skip-seed --skip-generate", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
};
