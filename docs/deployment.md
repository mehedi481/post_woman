# Deployment

POST_WOMAN runs as two Node.js services plus MySQL. The repository ships Dockerfiles and a
Compose stack.

> **Verification status:** the production builds (`next build` standalone output, the bundled
> execution service, the migration toolkit produced by `pnpm deploy`) were built and run
> successfully outside Docker, and the full E2E suite passed against them. The Dockerfiles
> and `docker-compose.yml` themselves could not be built on the development machine (Docker
> was not installed) — build and smoke-test them before the first production rollout.

## Docker Compose

```bash
cp .env.docker.example .env.docker   # fill in every secret
docker compose --env-file .env.docker up -d --build
```

Services:

| Service     | Purpose                                                                                | Networks         |
| ----------- | -------------------------------------------------------------------------------------- | ---------------- |
| `mysql`     | MySQL 8.4 with a persistent volume                                                     | internal         |
| `web`       | Next.js app; runs `prisma migrate deploy` on start (`SKIP_MIGRATIONS=true` to disable) | internal, public |
| `execution` | Outbound HTTP/WebSocket and script sandbox; **no DB access, no encryption key**        | internal, egress |
| `backup`    | Nightly `mysqldump` with retention (`BACKUP_RETENTION_DAYS`) into `./backups`          | internal         |

Containers run as non-root, read-only, with all capabilities dropped and `no-new-privileges`.

## Reverse proxy and TLS

Put a TLS-terminating reverse proxy in front:

- `https://postwoman.example.com` → `web:3000` (set `PUBLIC_URL` to this URL).
- `wss://postwoman-ws.example.com/v1/ws` → `execution:4000/v1/ws` with WebSocket upgrade
  (set `EXECUTION_WS_PUBLIC_URL`). Do **not** expose `/v1/http` or `/v1/scripts`.
- Forward `X-Forwarded-For` / `X-Forwarded-Proto`.

## Without Docker

```bash
pnpm install --frozen-lockfile
pnpm db:deploy                                   # apply migrations
pnpm --filter @post-woman/web build
pnpm --filter @post-woman/execution build
# web: copy .next/static and public into .next/standalone/apps/web, then
node apps/web/.next/standalone/apps/web/server.js
# execution:
node apps/execution/dist/main.mjs
```

Remove any `.env` copied into `.next/standalone` and provide configuration through the
process environment or a secret manager.

## Backups and keys

- The `backup` service writes compressed logical dumps. Secrets inside are encrypted;
  **back up `ENCRYPTION_KEY` separately** — without it encrypted values cannot be restored.
- Users can also export per-workspace backups (Settings → Data).
- Restore a dump with `gunzip -c dump.sql.gz | mysql -u … post_woman`.

## Upgrades

1. Back up the database.
2. Deploy the new images; `web` applies migrations on start.
3. Check `/api/health` (database and execution service reachability) and the execution
   service's `/health`.

## Scaling notes

- Rate limits and WebSocket session caps are in-memory per instance. Run one execution
  instance, or add a shared store before scaling out.
- Sessions are database-backed; multiple web instances work behind a load balancer.

## Monitoring

- Health: `GET /api/health` (web, 200/503) and `GET /health` (execution).
- Logs: structured JSON on stdout from both services, secrets redacted. Unhandled request
  errors are logged by `apps/web/src/instrumentation.ts` (`onRequestError`); integrate an
  error tracker there.
