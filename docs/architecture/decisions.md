# Architecture Decision Records

Status values: **Accepted**, **Proposed** (to be confirmed when the stage starts),
**Superseded**.

---

## ADR-001 — pnpm monorepo with apps/web, apps/execution, packages/*

**Status:** Accepted
**Context:** Frontend, application backend, execution engine and database code must be
separated but share types.
**Decision:** pnpm workspaces. `apps/web` (Next.js), `apps/execution` (Fastify),
`packages/database`, `packages/shared`, `packages/config`. Internal packages are consumed
as TypeScript source (`"exports"` pointing at `src/*.ts`) and compiled by the consuming
app, which avoids a separate build step per package during development.
**Consequences:** One lockfile, one install. Execution service is built with `tsc`/`tsx`
and must transpile workspace packages itself.

## ADR-002 — Next.js Route Handlers for the application API

**Status:** Accepted
**Decision:** Application CRUD lives in Next.js Route Handlers (and Server Components for
reads) rather than a second API server. Handlers are thin: parse → authorize → service.
**Consequences:** Fewer moving parts. Business logic lives in `src/server/**` modules
that are unit-testable without Next.js.

## ADR-003 — Dedicated execution service with no database access

**Status:** Accepted
**Context:** Arbitrary outbound requests are the main SSRF and resource-exhaustion risk;
long-running requests and WebSockets need a persistent process.
**Decision:** A separate Fastify service executes outbound traffic. It receives fully
resolved requests from `apps/web` over HTTP with a signed short-lived token and returns
results. It never connects to MySQL and has no `ENCRYPTION_KEY`.
**Consequences:** Compromise of the executor does not expose stored data. Cookie jars and
history are persisted by `apps/web`. One extra network hop per request (negligible next
to the target request).

## ADR-004 — Merge `validation` and `api-types` into `packages/shared`

**Status:** Accepted
**Decision:** Zod schemas are the single source of truth; TypeScript types are derived with
`z.infer`. Both live in `packages/shared`.
**Consequences:** Less fragmentation. If `shared` grows too large it can be split by
domain later.

## ADR-005 — Better Auth for identity; application-owned organizations and authorization

**Status:** Accepted
**Context:** Better Auth provides email/password, sessions, verification, password
reset, rate limiting, and an organization plugin. Our model needs workspace-level
membership inside organizations, four roles with role caps, hashed invitation tokens,
ownership transfer in a transaction, audit logs, and a single authorization module.
**Decision:** Use Better Auth core for identity, sessions, email verification and password
reset (Prisma adapter, MySQL). Implement `Organization`, `OrganizationMember`,
`Invitation`, `Workspace`, `WorkspaceMember` as application models with a central
authorization service. Do **not** use the Better Auth organization plugin.
**Consequences:** We write invitation/membership logic ourselves (Stage 5), but there is
exactly one place that decides permissions and one role vocabulary. Revisit if the
plugin's access-control model gains workspace-level scoping.

## ADR-006 — Secrets encryption: AES-256-GCM with versioned envelope

**Status:** Accepted
**Decision:** Sensitive values (secret environment variables, stored auth credentials,
proxy credentials, cookie values) are encrypted with AES-256-GCM using Node `crypto`.
Format: `v1.<keyId>.<iv b64url>.<tag b64url>.<ciphertext b64url>`. Key(s) come from
`ENCRYPTION_KEY` (base64, 32 bytes) and optional `ENCRYPTION_KEYS_PREVIOUS` for rotation.
Additional authenticated data binds ciphertext to its row (`<table>:<id>:<field>`) so a
ciphertext cannot be copied to another row.
**Consequences:** Keys never live in the database. Key loss = data loss; documented in
deployment docs.

## ADR-007 — SSRF protection via pinned DNS in a custom Undici dispatcher

**Status:** Accepted
**Decision:** The executor resolves the hostname itself, rejects the request if **any**
resolved address is in a blocked range (loopback, RFC1918, link-local incl.
169.254.169.254, CGNAT, ULA, multicast, unspecified, IPv4-mapped IPv6 variants), then
connects to the validated IP using a custom `connect.lookup` so a second DNS answer
cannot be swapped in (rebinding). Redirects are followed manually (Undici redirects off),
re-running validation on every hop. Only `http:`/`https:` (and `ws:`/`wss:`) schemes.
Self-hosters may opt in to private ranges with `EXECUTION_ALLOW_PRIVATE_NETWORKS=true`
or a CIDR allowlist, which is surfaced in the UI. Metadata endpoints stay blocked even
then.
**Consequences:** Local-development targets (`localhost`) are blocked by default; this
is documented and configurable.

## ADR-008 — Optimistic concurrency with integer `version`

**Status:** Accepted
**Decision:** Collections, folders, requests, environments and workspace settings have
`version Int`. Updates use `updateMany({ where: { id, version: expected } })` and treat
0 affected rows as `409 CONFLICT`, returning the current server copy so the UI can offer
reload / overwrite / keep-local-draft.
**Consequences:** Never silently overwrites a teammate's newer change.

## ADR-009 — Request configuration stored as validated JSON columns

**Status:** Accepted
**Decision:** Params, headers, body config, scripts and settings are stored as JSON
columns validated by Zod schemas from `packages/shared` on every write and read. Auth
configuration is stored encrypted as a whole (`authConfigEnc`) because it routinely
contains credentials.
**Consequences:** No per-header tables (they are never queried individually). Schema
evolution handled by a `schemaVersion` field inside the JSON plus migration functions.

## ADR-010 — Script sandbox

**Status:** Accepted (Stage 4) — QuickJS/WASM, with a fresh WASM module instance per run
**Decision candidate:** Run user scripts in QuickJS compiled to WebAssembly
(`quickjs-emscripten`) inside a worker thread of the execution service. The WASM boundary
gives no filesystem/network/Node APIs by construction; QuickJS supports memory limits and
an interrupt handler for CPU time limits; the worker can be terminated if it hangs.
Alternative: `isolated-vm` (V8 isolates; native addon, must verify Node 26 support).
Node `vm` and `eval`/`Function` are explicitly rejected as security boundaries.
**Consequences:** Scripts see only the injected `pm`-like API (`variables`, `request`,
`response`, `test`, `expect`). Asynchronous network calls from scripts are not supported
initially.

## ADR-011 — Email provider abstraction

**Status:** Accepted
**Decision:** `EMAIL_PROVIDER=smtp|console`. `smtp` uses Nodemailer with credentials from
env. `console` writes the email to the server log, clearly labeled "NOT DELIVERED", and
API responses report `delivery: "not_configured"` so the UI never claims an email was
sent. Email verification enforcement is controlled by `AUTH_REQUIRE_EMAIL_VERIFICATION`.

## ADR-012 — Prisma 7 with the MariaDB driver adapter for MySQL

**Status:** Accepted
**Context:** Prisma 7 uses driver adapters and `prisma.config.ts`. The npm `latest` tag
of the `prisma` CLI currently points at an 8.0 release candidate.
**Decision:** Pin the stable 7.x line for `prisma`, `@prisma/client` and
`@prisma/adapter-mariadb` (MySQL-compatible).
**Consequences:** Re-evaluate when Prisma 8 is stable.

## ADR-013 — Route protection

**Status:** Accepted
**Decision:** Next.js `proxy.ts` (formerly middleware) does an optimistic redirect when
the session cookie is absent. Real enforcement happens in every Server Component layout
and Route Handler via `auth.api.getSession()` + the authorization service.
**Consequences:** A forged cookie only gets past the redirect, never past data access.

## ADR-014 — Personal workspace provisioning

**Status:** Accepted
**Decision:** On user creation, a Better Auth `databaseHooks.user.create.after` hook
creates the default personal workspace and its OWNER membership in one transaction.
`Workspace.defaultForUserId` is unique, making provisioning idempotent; an
`ensurePersonalWorkspace()` call on first authenticated page load repairs users whose hook
failed.

## ADR-015 — Cache Components disabled in Next.js 16

**Status:** Accepted
**Context:** `create-next-app` enables `cacheComponents` and `partialPrefetching`. With them,
every session read must sit behind `<Suspense>` and is excluded from the static shell.
Nearly every POST_WOMAN screen is per-user and session-bound.
**Decision:** Leave Cache Components off and render authenticated routes dynamically.
Pages that depend on runtime configuration call `connection()` so they are never
prerendered with build-time values.
**Consequences:** Simpler data access code. Revisit for public/marketing pages.

## ADR-016 — Single root `.env`

**Status:** Accepted
**Decision:** One `.env` at the repo root, read by Prisma (`prisma.config.ts`), tests, and
the web app. Next.js only loads `.env` from its own directory in all of its worker
processes, so `apps/web/.env` is a symlink to `../../.env` for local development.
Loading env inside `next.config.ts` or through `node --env-file` was tried and doesn't work:
render workers don't inherit the former, and Node refuses the latter when it is forwarded via
`NODE_OPTIONS`. In containers, configuration comes from real environment variables and no
file is needed.

## ADR-017 — AES-GCM associated data binds ciphertexts to their tenant

**Status:** Accepted (amends ADR-006)
**Decision:** The AAD is `<purpose>:<workspaceId>` (plus `<userId>` for per-user values such as
current values, cookies and history): e.g. `variable:<wid>`, `current-value:<uid>:<wid>`.
Row ids are not part of the AAD so rows can be duplicated within a workspace without
re-encryption. A ciphertext copied into another workspace (or another user's row) fails
authentication on decrypt.

## ADR-018 — Script sandbox isolation details

**Status:** Accepted
**Decision:** Scripts run in the execution service inside QuickJS compiled to WebAssembly
(`quickjs-emscripten`). Every run creates a new WASM module instance (~1.5 ms) with a 32 MB
memory limit, 512 KB stack, and a wall-clock interrupt deadline (3 s per phase). The scripting
API (`pw`, `pm`, `test`, `expect`, `request`, `response`, `console`) is implemented in
JavaScript _inside_ the VM over a JSON input; no host functions are exposed, so scripts have
no filesystem, network, timers, or process access. Results return as JSON. QuickJS aborts
(e.g. after stack exhaustion) only destroy that instance.
**Consequences:** No async network calls from scripts (`pm.sendRequest` is unsupported).

## ADR-019 — Live sync by polling

**Status:** Accepted
**Decision:** Shared workspaces sync by polling every 15 s (and on window focus): the tree is
refetched and open saved requests compare server versions via one batch endpoint. Unedited
tabs reload silently; edited tabs keep local changes and get a conflict on save (ADR-008).
**Consequences:** Up to 15 s staleness; no WebSocket/SSE infrastructure required. Revisit
with server-sent events if latency matters.

## ADR-020 — Defense-in-depth for the application API

**Status:** Accepted
**Decision:** Every Route Handler is wrapped by `route()`: same-origin `Origin` check for
mutations (CSRF), per-client mutation rate limit, Zod-validated input, and a uniform error
envelope. An automated test (`tests/unit/route-audit.test.ts`) fails if any route skips the
wrapper or authentication. Resources outside the caller's tenancy always return 404.

## ADR-021 — WebSocket relay through the execution service

**Status:** Accepted
**Decision:** Browsers connect to the execution service's `/v1/ws` gateway with a single-use,
30-second ticket (HMAC, `aud: "ws"`) minted by the web app after checking `request:execute`.
The gateway checks the `Origin`, caps sessions per user, limits message size (1 MB), idle time
(10 min) and session length (1 h), and connects to the target through the same SSRF guard
and pinned DNS lookup as HTTP. Message contents are never stored; only session metadata.
**Consequences:** `{{variables}}` are not resolved in WebSocket URLs/headers (resolving
secrets server-side and handing them to the browser would defeat secret protection).
