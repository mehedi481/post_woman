# Database Schema

MySQL 8+ (developed against MySQL 26.10), Prisma 7, charset `utf8mb4`.
Source of truth: `packages/database/prisma/schema.prisma`. This document explains the
design and marks which stage introduces each model. **All models below are implemented**
(migrations `init`, `collections_environments_history`, `cookies_tests_websockets`,
`invitations`).

## Conventions

- IDs: `String` primary keys. Application models use `cuid()`. Better Auth models use
  Better Auth-generated IDs.
- Timestamps: `createdAt @default(now())`, `updatedAt @updatedAt` on every mutable model.
- Soft delete: `deletedAt DateTime?` on user-facing containers (Organization, Workspace,
  Collection, Folder, Request, Environment). Queries go through services that add
  `deletedAt: null`. Hard deletes cascade from soft-deleted parents during purge.
- Concurrency: `version Int @default(1)` on shared editable resources (ADR-008).
- Encrypted columns end in `Enc` and hold the ADR-006 envelope (`TEXT`).
- Table names are snake_case via `@@map`.

## Entity relationships

```
User ─┬─< Session
      ├─< Account
      ├─< OrganizationMember >── Organization ─┬─< Invitation
      │                                         └─< Workspace (ORGANIZATION)
      ├─< WorkspaceMember >── Workspace ─┬─< Collection ─┬─< Folder (self-nesting) ─< Request
      │                                   │               ├─< Request (root level)
      │                                   │               └─< CollectionVariable
      │                                   ├─< Environment ─< EnvironmentVariable ─< VariableCurrentValue (per user)
      │                                   ├─< RequestHistory (per user) ─< TestResult
      │                                   ├─< Cookie (per user)
      │                                   └─< ActivityLog
      └── Workspace (PERSONAL, via ownerUserId)
Request ─< RequestVersion
```

## Stage 1 models

### Better Auth core (`user`, `session`, `account`, `verification`)

Shapes required by Better Auth's Prisma adapter. `account.password` holds the hash
produced by Better Auth (scrypt). Application fields on `User`: none beyond Better Auth's
`name`, `email`, `emailVerified`, `image`.

### Organization (Stage 1 table, features in Stage 5)

| Field     | Type           | Notes            |
| --------- | -------------- | ---------------- |
| id        | String cuid    |                  |
| name      | VarChar(100)   |                  |
| slug      | VarChar(64)    | unique           |
| logoUrl   | VarChar(2048)? |                  |
| settings  | Json           | validated by Zod |
| deletedAt | DateTime?      |                  |

Created now because `Workspace.organizationId` references it; no UI until Stage 5.

### OrganizationMember

`(organizationId, userId)` unique. `role` enum `OrganizationRole { OWNER ADMIN EDITOR VIEWER }`.
Invariant (enforced in service + transaction): exactly one OWNER per organization.
Index on `userId` for "my organizations".

### Workspace

| Field            | Type                                           | Notes                                                                          |
| ---------------- | ---------------------------------------------- | ------------------------------------------------------------------------------ |
| id               | String cuid                                    |                                                                                |
| name             | VarChar(100)                                   |                                                                                |
| type             | enum `WorkspaceType { PERSONAL ORGANIZATION }` |                                                                                |
| ownerUserId      | String? → User                                 | set iff PERSONAL                                                               |
| organizationId   | String? → Organization                         | set iff ORGANIZATION                                                           |
| defaultForUserId | String? unique                                 | set only on a user's default personal workspace; makes provisioning idempotent |
| description      | VarChar(500)?                                  |                                                                                |
| settings         | Json                                           | defaults to `{}`                                                               |
| version          | Int                                            |                                                                                |
| deletedAt        | DateTime?                                      |                                                                                |

Ownership XOR (PERSONAL ⇒ owner set, org null; ORGANIZATION ⇒ org set, owner null) is
enforced in the workspace service (the only code path that creates workspaces) and covered
by tests. A MySQL `CHECK` constraint is not possible here because MySQL prohibits CHECK
constraints on columns that carry `ON DELETE CASCADE` foreign keys.
Indexes: `ownerUserId`, `organizationId`.

### WorkspaceMember

`(workspaceId, userId)` unique; `role` enum `WorkspaceRole { OWNER ADMIN EDITOR VIEWER }`.
PERSONAL workspaces have exactly one member, the owner, with role OWNER.
For ORGANIZATION workspaces the effective role is computed by the authorization service:
org OWNER/ADMIN ⇒ workspace ADMIN-level access on every org workspace; others need a
`WorkspaceMember` row and their workspace role is capped by their organization role
(an org VIEWER cannot be a workspace EDITOR).

### ActivityLog

| Field                                                                                           | Type                             | Notes                    |
| ----------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------ |
| id                                                                                              | String cuid                      |                          |
| actorUserId                                                                                     | String? → User (SetNull)         | null for system actions  |
| organizationId                                                                                  | String? → Organization (Cascade) |                          |
| workspaceId                                                                                     | String? → Workspace (Cascade)    |                          |
| action                                                                                          | VarChar(64)                      | e.g. `workspace.created` |
| targetType                                                                                      | VarChar(32)                      |                          |
| targetId                                                                                        | VarChar(64)?                     |                          |
| metadata                                                                                        | Json                             | never contains secrets   |
| ipAddress                                                                                       | VarChar(64)?                     |                          |
| createdAt                                                                                       | DateTime                         |                          |
| Indexes: `(workspaceId, createdAt)`, `(organizationId, createdAt)`, `(actorUserId, createdAt)`. |

## Stage 3 models

### Collection

`workspaceId` (Cascade), `name`, `description`, `authConfigEnc Text?` (inheritable auth),
`scripts Json` (pre/post), `position Int`, `version`, `createdById`, `deletedAt`.
Index `(workspaceId, deletedAt, position)`.

### Folder

`collectionId` (Cascade), `parentFolderId?` (self, Cascade), `name`, `authConfigEnc?`,
`scripts Json`, `position`, `version`, `deletedAt`. Depth limit (16) enforced in service;
cycle prevention on move (a folder cannot become its own descendant).
Index `(collectionId, parentFolderId, position)`.

### Request

`collectionId` (Cascade), `folderId?` (Cascade), `name`, `method` enum, `url Text`,
`params Json`, `headers Json`, `body Json` (mode + content; binary/file parts are **not**
stored, only metadata), `authConfigEnc Text?` (null ⇒ inherit), `authMode` enum
(`INHERIT NONE BEARER BASIC API_KEY CUSTOM`), `scripts Json`, `settings Json`
(timeout, redirects, SSL verify, proxy override), `position`, `version`,
`createdById`, `updatedById`, `deletedAt`.
Index `(collectionId, folderId, position)`, fulltext candidate on `name` later.

`workspaceId` is denormalized onto Folder and Request so every authorization check is a
single indexed lookup; services assert it equals the parent collection's workspace on
every write.

### RequestVersion (Stage 5 feature, table Stage 3)

`requestId` (Cascade), `version Int`, `snapshot Json` (secrets redacted), `authorId`,
`createdAt`. Unique `(requestId, version)`.

### Environment

`workspaceId` (Cascade), `name`, `kind` enum `{ STANDARD GLOBALS }` (one GLOBALS per
workspace, unique `(workspaceId, globalsKey)` trick: `globalsKey` = `'globals'` or null),
`version`, `deletedAt`.

### EnvironmentVariable

`environmentId` (Cascade), `key VarChar(255)`, `initialValue Text?` (plaintext, non-secret
only), `initialValueEnc Text?` (secret only), `isSecret Boolean`, `enabled Boolean`,
`description`, `position`. Unique `(environmentId, key)`.

### CollectionVariable

Same shape as EnvironmentVariable, keyed to `collectionId`.

### VariableCurrentValue

Per-user "current value" overrides: `userId`, `variableId`, `scope` enum
(`ENVIRONMENT COLLECTION`), `valueEnc Text` (always encrypted — may be secret).
Unique `(userId, scope, variableId)`.

### RequestHistory

`workspaceId` (Cascade), `userId` (Cascade), `requestId?` (SetNull), `method`, `url Text`
(resolved, with secret query values masked), `requestSnapshot Json` (redacted),
`status Int?`, `errorCode VarChar(64)?`, `durationMs Int`, `responseSize Int`,
`responseHeaders Json?`, `createdAt`. Response bodies are not stored.
Index `(workspaceId, userId, createdAt)`. Retention job prunes beyond N entries/user.

## Stage 4 models

### TestResult

`historyId` (Cascade), `name`, `passed Boolean`, `errorMessage Text?`, `durationMs`.

### Cookie

`workspaceId` (Cascade), `userId` (Cascade), `domain`, `path`, `name`, `valueEnc Text`,
`expiresAt?`, `secure`, `httpOnly`, `sameSite`, `hostOnly`. Unique
`(workspaceId, userId, domain, path, name)`. Personal and team cookies cannot mix because
cookies are keyed by workspace _and_ user.

### WebSocketSessionMetadata

`workspaceId`, `userId`, `url`, `connectedAt`, `closedAt?`, `closeCode?`,
`messagesSent`, `messagesReceived`. Message contents are not persisted.

## Stage 5 models

### Invitation

`organizationId` (Cascade), `email VarChar(255)` (lower-cased), `role`,
`workspaceIds Json` (optional initial workspace grants), `tokenHash Char(64)` unique
(SHA-256 of a 32-byte random token; the raw token exists only in the email link),
`status` enum `{ PENDING ACCEPTED REJECTED REVOKED EXPIRED }`, `expiresAt`,
`invitedById`, `acceptedById?`, `pendingKey VarChar(320)?` unique — set to
`<orgId>:<email>` while PENDING and nulled otherwise, which enforces "one active
invitation per email per org" at the database level.
Acceptance requires the signed-in user's verified email to equal `email`.

## Cascade policy

| Parent deleted (hard) | Effect                                                                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User                  | Sessions, accounts, memberships, personal workspaces (and everything in them), history, cookies cascade. ActivityLog actor set null. Organization ownership must be transferred first (service blocks deletion). |
| Organization          | Org workspaces, members, invitations, activity cascade.                                                                                                                                                          |
| Workspace             | All collections/environments/history/cookies/activity cascade.                                                                                                                                                   |
| Collection / Folder   | Children cascade.                                                                                                                                                                                                |

Soft delete is the default user action; hard delete happens in a purge job after a
retention window (Stage 6).

## Encryption at rest (summary)

| Column                                                                        | AAD (ADR-017)                          |
| ----------------------------------------------------------------------------- | -------------------------------------- |
| `request.authConfigEnc`                                                       | `request-auth:<workspaceId>`           |
| `collection.authConfigEnc`, `folder.authConfigEnc`                            | `container-auth:<workspaceId>`         |
| `environment_variable.initialValueEnc`, `collection_variable.initialValueEnc` | `variable:<workspaceId>`               |
| `variable_current_value.valueEnc`                                             | `current-value:<userId>:<workspaceId>` |
| `request_version.snapshotEnc`                                                 | `snapshot:<workspaceId>`               |
| `request_history.snapshotEnc`                                                 | `history:<userId>:<workspaceId>`       |
| `cookie.valueEnc`                                                             | `cookie:<userId>:<workspaceId>`        |
| `workspace.settings.proxy.passwordEnc`                                        | `proxy:<workspaceId>`                  |

Invitation tokens are stored as SHA-256 hashes only (`invitation.tokenHash`).
