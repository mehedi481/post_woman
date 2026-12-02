/**
 * Workspace permission matrix. This is the single source of truth for which workspace
 * role may perform which action. The server's authorization service evaluates it; the UI
 * may use it to hide controls, but hiding is never the enforcement mechanism.
 */

export const WORKSPACE_ROLES = ["OWNER", "ADMIN", "EDITOR", "VIEWER"] as const;
export type WorkspaceRoleName = (typeof WORKSPACE_ROLES)[number];

export const WORKSPACE_ACTIONS = [
  "workspace:read",
  "workspace:update",
  "workspace:delete",
  "workspace:manage_members",
  "workspace:view_activity",
  "resource:read",
  "resource:write",
  "request:execute",
  "secret:read",
] as const;
export type WorkspaceAction = (typeof WORKSPACE_ACTIONS)[number];

const MATRIX: Record<WorkspaceRoleName, ReadonlySet<WorkspaceAction>> = {
  OWNER: new Set(WORKSPACE_ACTIONS),
  ADMIN: new Set<WorkspaceAction>([
    "workspace:read",
    "workspace:update",
    "workspace:manage_members",
    "workspace:view_activity",
    "resource:read",
    "resource:write",
    "request:execute",
    "secret:read",
  ]),
  EDITOR: new Set<WorkspaceAction>([
    "workspace:read",
    "resource:read",
    "resource:write",
    "request:execute",
    "secret:read",
  ]),
  VIEWER: new Set<WorkspaceAction>(["workspace:read", "resource:read", "request:execute"]),
};

export function workspaceRoleCan(role: WorkspaceRoleName, action: WorkspaceAction): boolean {
  return MATRIX[role].has(action);
}

const RANK: Record<WorkspaceRoleName, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 };

/** Returns the less privileged of two roles (used to cap workspace roles by org role). */
export function minWorkspaceRole(a: WorkspaceRoleName, b: WorkspaceRoleName): WorkspaceRoleName {
  return RANK[a] <= RANK[b] ? a : b;
}
