#!/bin/sh
# Production start: migrate, optionally load demo data, then serve.
# A failed migration stops the deploy instead of starting on a broken schema.
set -e
node scripts/migrate.js
if [ "$SEED_DEMO_DATA" = "true" ]; then
  npm run db:seed || echo "Demo seed failed; continuing so the app still starts."
fi
exec node_modules/.bin/next start -p "${PORT:-8080}"
