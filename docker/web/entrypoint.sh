#!/bin/sh
set -eu
# Apply pending migrations (safe to run on every start; no-op when up to date).
if [ "${SKIP_MIGRATIONS:-false}" != "true" ]; then
  cd /migrator && node node_modules/prisma/build/index.js migrate deploy
fi
cd /app/apps/web
exec node server.js
