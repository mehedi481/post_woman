# syntax=docker/dockerfile:1.7
# POST_WOMAN web app (Next.js standalone) — also runs database migrations on start.
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN npm install -g pnpm@10.34.9
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY apps/execution/package.json apps/execution/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/config/package.json packages/config/
COPY apps/web/scripts apps/web/scripts
COPY packages/database/prisma packages/database/prisma
COPY packages/database/prisma.config.ts packages/database/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @post-woman/database generate && pnpm --filter @post-woman/web build
# Minimal migration toolkit (prisma CLI + schema) for the runtime image.
RUN pnpm --filter @post-woman/database deploy --legacy --prod=false /migrator

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd -r app && useradd -r -g app -d /app app
WORKDIR /app
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /repo/apps/web/public ./apps/web/public
COPY --from=build --chown=app:app /migrator /migrator
COPY --chown=app:app docker/web/entrypoint.sh /entrypoint.sh
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/entrypoint.sh"]
