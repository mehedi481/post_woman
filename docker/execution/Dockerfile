# syntax=docker/dockerfile:1.7
# POST_WOMAN execution service (Fastify). Has no database access and no encryption key.
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN npm install -g pnpm@10.34.9
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/execution/package.json apps/execution/
COPY packages/shared/package.json packages/shared/
COPY packages/config/package.json packages/config/
RUN pnpm install --frozen-lockfile --filter @post-woman/execution...
COPY apps/execution apps/execution
COPY packages/shared packages/shared
COPY packages/config packages/config
RUN pnpm --filter @post-woman/execution build && pnpm --filter @post-woman/execution deploy --legacy --prod /out && cp -R apps/execution/dist /out/dist

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production EXECUTION_HOST=0.0.0.0 EXECUTION_PORT=4000
RUN groupadd -r app && useradd -r -g app -d /app app
WORKDIR /app
COPY --from=build --chown=app:app /out ./
USER app
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.mjs"]
