# Workspaces and Authorization

## Model

- Every user gets a **default personal workspace** at registration ("My Workspace"). It
  can be renamed but not deleted.
- Users can create more personal workspaces, and rename or delete them.
- Personal workspaces are private: exactly one member (the owner). No sharing path exists.
- Organization workspaces belong to an organization and are invitation-only (see
  `collaboration.md`).

## Authorization service

All access decisions go through `apps/web/src/server/authz/`:

- `resolve.ts` — `resolveWorkspaceRole()`, a pure function that returns the caller's
  effective role or `null`. Unit-tested exhaustively.
- `workspace.ts` — `getWorkspaceAccess()` loads ownership and memberships **from the
  database** and calls the resolver; `requireWorkspacePermission()` additionally checks the
  action against the permission matrix in `packages/shared/src/permissions.ts`.

Rules:

| Workspace    | Who has access                                                         | Effective role                    |
| ------------ | ---------------------------------------------------------------------- | --------------------------------- |
| Personal     | Only the owner (`ownerUserId`) who also holds the OWNER membership row | OWNER                             |
| Organization | Org OWNER                                                              | OWNER                             |
|              | Org ADMIN                                                              | ADMIN                             |
|              | Org EDITOR/VIEWER **with** a workspace membership                      | workspace role capped by org role |
|              | Anyone else, or anyone after the org is deleted                        | none                              |

Permission matrix (workspace role → actions):

| Action                   | OWNER | ADMIN | EDITOR | VIEWER |
| ------------------------ | :---: | :---: | :----: | :----: |
| workspace:read           |   ✓   |   ✓   |   ✓    |   ✓    |
| workspace:update         |   ✓   |   ✓   |        |        |
| workspace:delete         |   ✓   |       |        |        |
| workspace:manage_members |   ✓   |   ✓   |        |        |
| workspace:view_activity  |   ✓   |   ✓   |        |        |
| resource:read            |   ✓   |   ✓   |   ✓    |   ✓    |
| resource:write           |   ✓   |   ✓   |   ✓    |        |
| request:execute          |   ✓   |   ✓   |   ✓    |   ✓    |
| secret:read              |   ✓   |   ✓   |   ✓    |        |

**No access looks the same as not found:** an inaccessible or malformed workspace ID returns
`404 NOT_FOUND`, so IDs from other tenants can't be probed. `403 FORBIDDEN` is only returned
when the caller can see the workspace but their role doesn't allow the action.

## API

| Method | Path                  | Permission       | Notes                                                                                                |
| ------ | --------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| GET    | `/api/workspaces`     | signed in        | Workspaces the caller can access                                                                     |
| POST   | `/api/workspaces`     | signed in        | Create a personal workspace `{ name, description? }`                                                 |
| GET    | `/api/workspaces/:id` | workspace:read   |                                                                                                      |
| PATCH  | `/api/workspaces/:id` | workspace:update | `{ name?, description?, expectedVersion }`. Returns `409 CONFLICT` if the version is stale (ADR-008) |
| DELETE | `/api/workspaces/:id` | workspace:delete | Soft delete. The default workspace can't be deleted                                                  |

Errors always have the shape `{ "error": { "code", "message", "details?" } }`.

Every create, update and delete writes an `ActivityLog` entry in the same transaction.
