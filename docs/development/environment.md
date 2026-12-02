# Environment Variables

All configuration comes from environment variables (root `.env` in development, see ADR-016).
Both services validate their configuration at startup and exit with a readable message.

## Web app (`apps/web`)

| Variable                                                                            | Required  | Default                 | Description                                                                                   |
| ----------------------------------------------------------------------------------- | --------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                      | yes       |                         | MySQL URL. Local: `?allowPublicKeyRetrieval=true`; production: TLS.                           |
| `BETTER_AUTH_SECRET`                                                                | yes       |                         | ≥32 chars; signs sessions. Rotating signs everyone out.                                       |
| `BETTER_AUTH_URL`                                                                   | yes       |                         | Public base URL. Used for email links, the same-origin check and secure cookies (`https://`). |
| `AUTH_REQUIRE_EMAIL_VERIFICATION`                                                   | no        | `false`                 | Block sign-in until verified (needs working email).                                           |
| `AUTH_SIGNUP_RATE_LIMIT_PER_MINUTE`                                                 | no        | `5`                     | Sign-ups per IP per minute.                                                                   |
| `API_RATE_LIMIT_PER_MINUTE`                                                         | no        | `600`                   | Application API mutations per client per minute.                                              |
| `ENCRYPTION_KEY`                                                                    | yes       |                         | 32 random bytes, base64. Encrypts secrets at rest. **Losing it makes secrets unrecoverable.** |
| `ENCRYPTION_KEYS_PREVIOUS`                                                          | no        |                         | Comma-separated previous keys, for rotation.                                                  |
| `INTERNAL_SERVICE_SECRET`                                                           | yes       |                         | ≥32 chars; shared with the execution service; signs internal tokens and WS tickets.           |
| `EXECUTION_URL`                                                                     | no        | `http://127.0.0.1:4000` | Internal URL of the execution service.                                                        |
| `EXECUTION_WS_PUBLIC_URL`                                                           | no        | `ws://localhost:4000`   | Browser-facing WebSocket gateway origin (also added to the CSP).                              |
| `EMAIL_PROVIDER`                                                                    | no        | `console`               | `console` (log, NOT delivered) or `smtp`.                                                     |
| `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` | with smtp |                         | SMTP transport.                                                                               |

## Execution service (`apps/execution`)

| Variable                            | Required | Default                 | Description                                                            |
| ----------------------------------- | -------- | ----------------------- | ---------------------------------------------------------------------- |
| `INTERNAL_SERVICE_SECRET`           | yes      |                         | Same value as the web app.                                             |
| `EXECUTION_HOST` / `EXECUTION_PORT` | no       | `127.0.0.1` / `4000`    | Listen address.                                                        |
| `EXECUTION_ALLOW_PRIVATE_NETWORKS`  | no       | `false`                 | Allow RFC1918/loopback/ULA targets (metadata stays blocked).           |
| `EXECUTION_ALLOWED_CIDRS`           | no       |                         | Always-allowed CIDRs, e.g. `10.20.0.0/16`.                             |
| `EXECUTION_MAX_RESPONSE_BYTES`      | no       | `10485760`              | Response body cap.                                                     |
| `EXECUTION_MAX_REQUEST_BYTES`       | no       | `31457280`              | Max request payload from the web app.                                  |
| `EXECUTION_RATE_LIMIT_PER_MINUTE`   | no       | `120`                   | Executions per user per minute.                                        |
| `EXECUTION_MAX_CONCURRENT_PER_USER` | no       | `10`                    | Concurrent executions per user.                                        |
| `EXECUTION_MAX_WS_PER_USER`         | no       | `5`                     | Concurrent WebSocket sessions per user.                                |
| `EXECUTION_WS_ALLOWED_ORIGINS`      | no       | `http://localhost:3000` | Comma-separated origins allowed to open WS sessions (the web app URL). |
| `LOG_LEVEL`                         | no       | `info`                  | Pino log level.                                                        |

## Development / tests

| Variable              | Description                                                            |
| --------------------- | ---------------------------------------------------------------------- |
| `SHADOW_DATABASE_URL` | Shadow DB for `prisma migrate dev`.                                    |
| `TEST_DATABASE_URL`   | Database wiped by integration tests (must differ from `DATABASE_URL`). |
| `E2E_BASE_URL`        | Run Playwright against another server (e.g. a production build).       |
