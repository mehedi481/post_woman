# Development Progress

Last updated: 2026-12-02. All six stages are implemented.

| Stage                          | Status                                          |
| ------------------------------ | ----------------------------------------------- |
| 1 — Foundation                 | ✅                                              |
| 2 — API Client Core            | ✅                                              |
| 3 — Collections & Environments | ✅                                              |
| 4 — Advanced API Testing       | ✅                                              |
| 5 — Team Collaboration         | ✅                                              |
| 6 — Production Readiness       | ✅ (Docker files not built locally — see below) |

## Test results (2026-12-02)

- `packages/shared`: 38 unit tests passed
- `apps/execution`: 64 tests passed (SSRF policy, executor against a local server, cookies, sandbox isolation, WebSocket gateway, internal auth, rate limits)
- `apps/web`: 95 tests passed (unit, route authorization audit, DB-backed integration incl. tenant-isolation matrix)
- Playwright: 20/20 E2E passed against the dev server **and** against the production standalone build
- `pnpm -r typecheck`, `pnpm -r lint`, `prettier --check`: clean

## Migrations

`init`, `collections_environments_history`, `cookies_tests_websockets`, `invitations`.

## Known limitations

- Dockerfiles and `docker-compose.yml` were written but not built (Docker not installed on the dev machine). The artifacts they package were built and verified outside Docker.
- SMTP delivery is implemented but untested against a real server; default `console` provider does not send email.
- Rate limits and WebSocket caps are in-memory per process.
- Live sync polls every 15 s (no push).
- `{{variables}}` are not resolved in WebSocket URLs/headers.
- Scripts cannot make network calls (`pm.sendRequest` unsupported); only a subset of the Postman `pm` API exists.
- Fine-grained per-collection permissions are not implemented; permissions are per workspace.
- Proxy mode cannot pin DNS for targets.
- Changing email address and deleting accounts are not offered.
- Soft-deleted data is never purged automatically.
- E2E tests write test users/data into the dev database.
- See `docs/security/overview.md` for residual security risks.
