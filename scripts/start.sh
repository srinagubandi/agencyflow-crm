#!/bin/sh
# Production start: migrate, seed admin logins (if configured), then serve.
# A failed migration stops the deploy instead of starting on a broken schema.
set -e
node scripts/migrate.js
npm run db:seed || echo "Seed failed; continuing so the app still starts."
exec node_modules/.bin/next start -p "${PORT:-8080}"
