import { minWorkspaceRole, type WorkspaceRoleName } from "@post-woman/shared";

type OrgRole = "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";

export interface RoleResolutionInput {
  userId: string;
  type: "PERSONAL" | "ORGANIZATION";
  ownerUserId: string | null;
  /** The user's WorkspaceMember role, if any. */
  workspaceMemberRole: WorkspaceRoleName | null;
  /** null when the workspace has no organization. */
  organizationDeleted: boolean | null;
  /** The user's OrganizationMember role, if any. */
  organizationRole: OrgRole | null;
}

/**
 * Pure role resolution, kept free of I/O so it can be exhaustively unit-tested.
 *
 * PERSONAL: only the owner, who must also hold the OWNER membership row.
 * ORGANIZATION: org OWNER → OWNER, org ADMIN → ADMIN on every org workspace; otherwise a
 * WorkspaceMember row is required and is capped by the organization role.
 */
export function resolveWorkspaceRole(input: RoleResolutionInput): WorkspaceRoleName | null {
  if (input.type === "PERSONAL") {
    if (input.ownerUserId !== input.userId) return null;
    return input.workspaceMemberRole === "OWNER" ? "OWNER" : null;
  }

  // ORGANIZATION
  if (input.organizationDeleted !== false) return null; // missing or deleted org
  const orgRole = input.organizationRole;
  if (!orgRole) return null; // not (or no longer) an org member
  if (orgRole === "OWNER") return "OWNER";
  if (orgRole === "ADMIN") return "ADMIN";
  if (!input.workspaceMemberRole) return null; // invitation-only workspace
  // Workspace OWNER is not grantable to non-owner org members; treat as ADMIN before capping.
  const wsRole = input.workspaceMemberRole === "OWNER" ? "ADMIN" : input.workspaceMemberRole;
  return minWorkspaceRole(wsRole, orgRole);
}
