# Local Development Setup

## Prerequisites

- Node.js 22+ (developed on Node 26), pnpm 10 (`npm i -g pnpm@10`)
- MySQL 8+ (developed on MySQL 26.10 via Homebrew)

## 1. Database

```sql
CREATE DATABASE post_woman        CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE post_woman_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE post_woman_test   CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'post_woman'@'localhost' IDENTIFIED BY '<strong password>';
GRANT ALL PRIVILEGES ON post_woman.*        TO 'post_woman'@'localhost';
GRANT ALL PRIVILEGES ON post_woman_shadow.* TO 'post_woman'@'localhost';
GRANT ALL PRIVILEGES ON post_woman_test.*   TO 'post_woman'@'localhost';
```

macOS: `brew install mysql && brew services start mysql`, then `mysql -u root`.

## 2. Configuration

```bash
cp .env.example .env              # fill in secrets: openssl rand -base64 32
ln -s ../../.env apps/web/.env    # Next.js reads .env from its own folder
```

See [`environment.md`](environment.md). To test against APIs on your own machine, set
`EXECUTION_ALLOW_PRIVATE_NETWORKS=true` (private ranges are blocked by default).

## 3. Install, migrate, run

```bash
pnpm install       # also generates the Prisma client and copies Monaco into public/
pnpm db:migrate
pnpm dev           # web on :3000 and execution service on :4000
```

With `EMAIL_PROVIDER=console`, verification/reset/invitation emails are **not sent**; the
link is printed in the web server log as a JSON line marked `email NOT DELIVERED`.

## 4. Tests

```bash
pnpm test        # unit + integration (shared, execution, web; web integration uses TEST_DATABASE_URL)
pnpm --filter @post-woman/web exec playwright install chromium   # first time
pnpm test:e2e    # starts (or reuses) an echo server on :4100, the execution service and the dev server
```

- Integration tests migrate `TEST_DATABASE_URL` and delete all rows before each test.
- E2E tests use the dev database, a shared test user (session cached in
  `apps/web/playwright/.auth/`), and a local echo server; they start the execution service
  with `EXECUTION_ALLOWED_CIDRS=127.0.0.0/8` so it can reach the echo server.
- To run E2E against a production build: build, start `.next/standalone/apps/web/server.js`
  and an execution service, then `E2E_BASE_URL=http://localhost:3100 pnpm test:e2e`.

## Troubleshooting

| Symptom                                       | Fix                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `Invalid server environment configuration`    | Missing value in `.env`, or missing `apps/web/.env` symlink              |
| `RSA public key is not available client side` | Add `allowPublicKeyRetrieval=true` (local) or use TLS                    |
| "The execution service is unavailable"        | Start it (`pnpm dev` starts both) and check `EXECUTION_URL`              |
| "Destination blocked" for localhost APIs      | Expected by default; see `EXECUTION_ALLOW_PRIVATE_NETWORKS`              |
| HTTP 429 on sign-up during repeated E2E runs  | Sign-up limit (5/min); wait or raise `AUTH_SIGNUP_RATE_LIMIT_PER_MINUTE` |
