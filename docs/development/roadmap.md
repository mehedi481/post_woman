# Development Roadmap

Six stages, implemented in order. A stage is complete only when its acceptance criteria
are verified (UI + backend + persistence + validation + authorization + error handling +
tests). Progress is tracked in `progress.md`.

## Dependency graph

```
Stage 1 Foundation ──► Stage 2 API Client Core ──► Stage 3 Collections/Environments
                                                         │
                                                         ▼
                        Stage 5 Team Collaboration ◄── Stage 4 Advanced Testing
                                     │
                                     ▼
                         Stage 6 Production Readiness
```

Authorization primitives are built in Stage 1 (workspace membership checks) so every
later module plugs into them; Stage 5 extends them with organization roles.

## Stage 1 — Foundation

Monorepo, Next.js + TS strict, Tailwind v4 + shadcn/ui, design tokens (dark default,
light), app shell layout, MySQL + Prisma 7, Better Auth (register, login, logout, email
verification, forgot/reset password, sessions), profile & change password, personal
workspace auto-provisioning, workspace dashboard, workspace rename/create, central authz
module, Vitest + Playwright setup, ESLint/Prettier.
**Acceptance:** app runs locally; DB works; register/login/logout; personal workspace
auto-created; protected routes; cross-user workspace access denied (tested).

## Stage 2 — API Client Core

`apps/execution` Fastify service with internal token auth, Undici executor, SSRF guard
(ADR-007), timeout/cancel/size limits. Three-panel resizable client, tabs, method/URL
builder, params/headers/auth/body editors (Monaco), response viewer (status, time, size,
headers, pretty/raw).
**Acceptance:** all methods; headers/params/JSON; auth types; errors; cancellation;
server-side execution (no CORS).

## Stage 3 — Collections and Environments

Collection/folder/request CRUD + nesting + drag-and-drop, tabs bound to saved requests,
history, environments + variables + precedence + dynamic variables, encryption of secrets,
auto-save with version conflicts, IndexedDB drafts, import/export foundation, cURL import.

## Stage 4 — Advanced API Testing

Script sandbox (ADR-010), pre/post scripts, test assertions, collection runner, JSON tree
viewer, cookie manager, multipart/file uploads, SSL/proxy/redirect settings, downloads,
Postman collection v2.1 import/export, WebSocket client, backup/restore, full export.

## Stage 5 — Team Collaboration

Organizations, invitations (hashed tokens, expiry, revoke, dedupe), roles + role caps,
org workspaces + membership, shared resources, activity logs, change history, ownership
transfer.

## Stage 6 — Production Readiness

Security review, authorization audit + tenant isolation test suite, performance and
indexes, logging/monitoring hooks, backup automation, Dockerfiles + compose, production
config, deployment and user docs, full regression.

## Security-sensitive modules (extra review required)

1. Execution SSRF guard and redirect handling (Stage 2)
2. Authorization service and tenant isolation (Stages 1, 5)
3. Secret encryption and redaction (Stage 3)
4. Script sandbox (Stage 4)
5. Invitation tokens and acceptance (Stage 5)
6. Import/restore parsers — untrusted input (Stages 3–4)
