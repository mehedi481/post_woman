# POST_WOMAN

A self-hostable API development and testing platform for individual developers and teams:
private workspaces, collections, environments, scripting and testing, with
organization workspaces and role-based access for team collaboration.

> **Status:** All six development stages are implemented and tested. See
> [`docs/development/progress.md`](docs/development/progress.md) for test results and known limitations.

## Stack

| Layer             | Technology                                                                                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Web app           | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui (Radix), TanStack Query, React Hook Form, Zod, Sonner |
| Auth              | Better Auth (email/password, verification, reset, sessions)                                                                              |
| Database          | MySQL 8+ with Prisma 7 (MariaDB driver adapter)                                                                                          |
| Execution service | Fastify + Undici + ws (Stage 2)                                                                                                          |
| Tooling           | pnpm workspaces, Vitest, Playwright, ESLint, Prettier                                                                                    |

## Repository layout

```
apps/web            Next.js app: UI, application API (route handlers), auth, authorization
apps/execution      Fastify execution service: HTTP, WebSocket, script sandbox
packages/database   Prisma schema, migrations, client
packages/shared     Zod contracts, shared types, permission matrix
packages/config     Shared TypeScript config
docs/               Architecture, database, security, development docs
```

## Quick start

Requirements: Node.js 22+, pnpm 10, MySQL 8+.

```bash
pnpm install
cp .env.example .env              # then fill in secrets; see docs/development/environment.md
ln -s ../../.env apps/web/.env    # Next.js reads .env from its own folder
pnpm db:migrate                   # apply migrations
pnpm dev                          # web :3000 + execution service :4000
```

Full instructions: [`docs/development/setup.md`](docs/development/setup.md).

## Common commands

| Command           | What it does                                         |
| ----------------- | ---------------------------------------------------- |
| `pnpm dev`        | Start the web app in development mode                |
| `pnpm build`      | Production build                                     |
| `pnpm typecheck`  | Type-check all packages                              |
| `pnpm lint`       | ESLint                                               |
| `pnpm test`       | Unit + integration tests (needs `TEST_DATABASE_URL`) |
| `pnpm test:e2e`   | Playwright end-to-end tests                          |
| `pnpm db:migrate` | Create/apply migrations in development               |
| `pnpm db:deploy`  | Apply migrations in production                       |

Production: see [`docs/deployment.md`](docs/deployment.md) (Docker Compose stack included).

## Documentation

- [User guide](docs/user-guide.md) · [Deployment](docs/deployment.md)
- Features: [request execution](docs/features/request-execution.md), [collections & environments](docs/features/collections-environments.md), [scripting & tests](docs/features/scripting-testing.md), [import/export](docs/features/import-export.md), [collaboration](docs/features/collaboration.md), [WebSocket](docs/features/websocket.md)

- [Architecture overview](docs/architecture/overview.md) · [Decisions (ADRs)](docs/architecture/decisions.md)
- [Database schema](docs/database/schema.md)
- [Authentication](docs/features/authentication.md) · [Workspaces & authorization](docs/features/workspaces.md)
- [Security](docs/security/overview.md)
- [Roadmap](docs/development/roadmap.md) · [Progress & known limitations](docs/development/progress.md)
