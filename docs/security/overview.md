# Security Overview

Security issues are release blockers. This document lists the controls in place, how they are
verified, and the residual risks that operators should know about.

## Threat model and controls

| Threat                               | Controls                                                                                                                                                        | Verified by                                                                                                                |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Cross-tenant data access             | Central authorization (`server/authz`), ownership read from DB, 404 for no access, invitation-only org workspaces, role caps                                    | `tests/integration/tenant-isolation.test.ts` (≈50 operations × personal + org), `teams.test.ts`, `workspaces.test.ts`, E2E |
| Missing authorization on a new route | `route()` wrapper + static audit                                                                                                                                | `tests/unit/route-audit.test.ts`                                                                                           |
| SSRF via request execution           | Unicast-only IP policy, pinned DNS, IP-literal and `localhost` checks, redirect revalidation, scheme allowlist, metadata blocklist                              | `apps/execution/test/ip-policy.test.ts`, `executor.test.ts`, E2E                                                           |
| SSRF via WebSocket                   | Same guard in the WS gateway, single-use tickets, Origin check                                                                                                  | `apps/execution/test/websocket.test.ts`, E2E                                                                               |
| Untrusted scripts                    | QuickJS/WASM per-run instance, no host APIs, memory/CPU/stack limits                                                                                            | `apps/execution/test/sandbox.test.ts`, E2E                                                                                 |
| Secret leakage                       | AES-256-GCM at rest with tenant-bound AAD, key outside DB, redaction for viewers, masking in echoes/logs/script output, secrets omitted from exports by default | `tests/unit/crypto.test.ts`, `collections.test.ts`, `stage4.test.ts`, `transfer.test.ts`                                   |
| Account takeover                     | scrypt, 10–128 char passwords, auth rate limits, session revocation on reset/password change, single-use reset tokens                                           | Manual runs, E2E                                                                                                           |
| CSRF                                 | SameSite=Lax cookies, Better Auth origin checks, `Origin` required on app mutations                                                                             | API runs                                                                                                                   |
| Invitation abuse                     | Hashed 256-bit tokens, 7-day expiry, one pending per email, verified-email binding, atomic single use, revocation                                               | `teams.test.ts`                                                                                                            |
| Clickjacking / XSS impact            | CSP (`frame-ancestors 'none'`, `object-src 'none'`), `X-Frame-Options: DENY`, `nosniff`, HTML previews in `sandbox=""` iframes                                  | E2E (sandbox), header checks                                                                                               |
| Resource exhaustion                  | Execution rate/concurrency limits, response size cap, timeouts, body size limits, API mutation rate limit, history retention                                    | Tests + configuration                                                                                                      |
| Log leakage                          | Redacting logger; executor logs host only; request error hook logs path without query                                                                           | Code review                                                                                                                |
| Executor compromise                  | No DB credentials, no encryption key, internal HMAC tokens, read-only container, dropped capabilities, separate network                                         | `docker-compose.yml`                                                                                                       |

## Residual risks and limitations

- **Echo endpoints**: a target API can reflect any header it receives. A viewer who executes a
  request that uses a secret variable could have the target echo that secret in the response
  body. Response bodies are not masked (they are the target's data). Treat "viewer can execute
  with team secrets" as "viewer can use the secret", not "viewer can never see it".
- **Proxy mode** cannot pin DNS (the proxy resolves the target). Targets are still resolved
  and checked first; names only the proxy can resolve are allowed through.
- **Rate limits are in-memory** per process. Multiple web or execution instances need a
  shared store (not implemented).
- **CSP** allows `'unsafe-inline'` scripts (Next.js bootstrap without nonces) and
  `'unsafe-eval'` in development only.
- **Email verification is optional** (`AUTH_REQUIRE_EMAIL_VERIFICATION`); invitation
  acceptance always requires a verified email regardless.
- **Next.js standalone output copies `.env` files** found next to the app. The Docker build
  excludes them via `.dockerignore`; when building elsewhere, don't ship that file.

## Operational guidance

- Keep `ENCRYPTION_KEY` in a secret manager and back it up separately from database backups.
  Rotate by moving the old key into `ENCRYPTION_KEYS_PREVIOUS` and setting a new key; existing
  values stay readable and new writes use the new key.
- Serve only over HTTPS (secure cookies and HSTS turn on automatically for `https://` URLs).
- Expose only the web app and the execution service's `/v1/ws` path; keep `/v1/http` and
  `/v1/scripts` on the internal network.

## Reporting

Report vulnerabilities privately to the maintainers, not in public issues.
