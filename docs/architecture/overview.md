# POST_WOMAN — Architecture Overview

POST_WOMAN is a self-hostable, web-based API development and testing platform for
individual developers and teams. This document describes the system as designed;
`docs/development/progress.md` records what is actually implemented.

## 1. System context

```
            ┌───────────────────────────── Browser ─────────────────────────────┐
            │  Next.js UI (React 19, Tailwind, shadcn/ui, Monaco, Zustand,      │
            │  TanStack Query, IndexedDB drafts)                                │
            └───────────────┬───────────────────────────────┬───────────────────┘
                            │ HTTPS (session cookie)        │ WSS (short-lived ticket, Stage 4)
                            ▼                               │
   ┌────────────────────────────────────────────┐           │
   │ apps/web — Next.js App Router               │           │
   │  • Pages / Server Components                │           │
   │  • Route Handlers  (/api/**)                │           │
   │  • Better Auth (identity, sessions)         │           │
   │  • Authorization service (centralized)      │           │
   │  • Variable resolution + secret decryption  │           │
   │  • Persistence via Prisma                   │           │
   └───────┬───────────────────────┬────────────┘           │
           │ Prisma (TCP)          │ HTTP + signed internal token
           ▼                       ▼                        ▼
   ┌──────────────┐     ┌──────────────────────────────────────────────┐
   │ MySQL 8      │     │ apps/execution — Fastify (persistent Node)   │
   │ (authoritative│    │  • HTTP execution (Undici, pinned DNS)       │
   │  data store) │     │  • SSRF guard, redirect revalidation         │
   └──────────────┘     │  • Timeouts, cancellation, size limits      │
                        │  • Proxy / TLS options                       │
                        │  • Cookie application (jar passed in/out)    │
                        │  • WebSocket sessions                        │
                        │  • Script sandbox (isolated, Stage 4)        │
                        │  • NO database access, NO user secrets at rest│
                        └──────────────────────────────────────────────┘
                                         │
                                         ▼
                                Target APIs on the internet
```

## 2. Components and responsibilities

### apps/web (Next.js App Router)

- **UI**: three-panel API client, workspace/organization management, settings.
- **Application API** (Route Handlers): thin handlers that validate input with Zod,
  call the authorization service, then call a feature service that uses Prisma.
- **Authentication**: Better Auth (email/password, email verification, password reset,
  sessions). Better Auth owns identity; POST_WOMAN owns authorization.
- **Authorization**: one module (`src/server/authz`) that answers "can user U perform
  action A on resource R?" It always derives organization/workspace from the database,
  never from client-supplied IDs alone.
- **Execution orchestration**: loads the saved request, resolves variables, decrypts
  secrets the caller is allowed to use, applies inherited auth, then sends a fully
  resolved request to the execution service. Persists history and cookie updates.

### apps/execution (Fastify)

- Stateless with respect to persistence: it receives a fully resolved request (plus the
  cookie jar slice and script context it needs) and returns the result. It has no
  database credentials, which limits the blast radius if it is compromised.
- Persistent Node.js process so it can hold long-running requests and WebSocket
  connections (not serverless).
- Accepts calls only with a short-lived HMAC-signed internal token
  (`INTERNAL_SERVICE_SECRET`) and is not exposed publicly except the WebSocket endpoint,
  which requires a per-connection ticket minted by `apps/web`.

### packages

| Package             | Purpose                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `packages/database` | Prisma schema, migrations, generated client, client singleton                                                                       |
| `packages/shared`   | Domain types, Zod contracts shared by web and execution, permission matrix, variable interpolation, cURL parser, encryption helpers |
| `packages/config`   | Shared `tsconfig` bases and ESLint/Prettier config                                                                                  |

The prompt suggested separate `validation` and `api-types` packages. They are merged
into `packages/shared` because the Zod schemas _are_ the API types (`z.infer`); splitting
them would create two packages that always change together. See ADR-004.

## 3. Request execution flow (Stage 2+)

1. Browser sends `POST /api/workspaces/:wid/execute` with the editor state (or a saved
   request id) and the selected environment id.
2. Route handler authenticates the session and checks `request:execute` on the workspace.
3. Server resolves variables (Global → Collection → Environment → Local), decrypts
   secrets, resolves inherited auth (request → folder chain → collection), and builds a
   `ResolvedHttpRequest`.
4. Server calls `POST {EXECUTION_URL}/v1/http/execute` with a signed internal token,
   forwarding an `AbortSignal` tied to the browser request.
5. Execution service validates the target (scheme, port, DNS → IP blocklist), connects
   to the **validated IP** (DNS pinning), follows redirects manually with revalidation,
   enforces timeout and response-size limits, and returns status, headers, body (base64
   for binary), timings and `Set-Cookie` results.
6. Server persists a history entry (redacted), cookie updates, and returns the result.
7. **Cancellation**: the browser aborts its fetch → Next.js aborts its upstream fetch →
   Fastify sees the socket close → the Undici request `AbortController` fires.

## 4. Data ownership model

- Every workspace is either **PERSONAL** (owned by one user) or **ORGANIZATION**
  (owned by an organization). All API resources (collections, folders, requests,
  environments, cookies, history) hang off a workspace.
- Access to a workspace is always via a `WorkspaceMember` row, or via an organization
  role of OWNER/ADMIN for organization workspaces.
- Personal workspaces never accept additional members.
- Request history and cookie jars are additionally scoped per user, even in shared
  workspaces, because they may contain one person's session data.

See `docs/database/schema.md` and `docs/security/authorization.md` (Stage 5).

## 5. Cross-cutting concerns

- **Validation**: every external input (HTTP body, query, params, imported files,
  internal service payloads) passes a Zod schema.
- **Errors**: a single `AppError` type with `code`, `status`, and safe `message`; route
  handlers convert it to `{ error: { code, message } }`. Unknown errors become a generic
  500 and are logged server-side without payloads.
- **Logging**: structured JSON (pino in the execution service via Fastify; a small logger
  in web). A redaction list removes `authorization`, `cookie`, `password`, `token`,
  `secret`, and variable values.
- **Secrets at rest**: AES-256-GCM with a key from `ENCRYPTION_KEY`, versioned
  ciphertext format to allow rotation (ADR-006).
- **Concurrency**: shared editable resources carry an integer `version`; updates must
  send `expectedVersion` and get `409 CONFLICT` on mismatch (ADR-008).
- **Local persistence**: IndexedDB stores drafts, open tabs, and UI preferences. The
  server remains the source of truth.

## 6. Deployment shape

`docker-compose.yml` (Stage 6) runs three containers: `web`, `execution`, `mysql`, on an
internal network. Only `web` (and the execution WebSocket route via the web reverse proxy
or a dedicated port) is published. The execution container gets an egress-only network
and no database credentials.
