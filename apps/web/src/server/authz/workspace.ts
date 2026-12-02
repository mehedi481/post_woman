import "server-only";
import { workspaceRoleCan, type WorkspaceAction, type WorkspaceRoleName } from "@post-woman/shared";
import { db } from "@/server/db";
import { forbidden, notFound } from "@/server/errors";
import { resolveWorkspaceRole } from "./resolve";

export interface WorkspaceAccess {
  workspace: {
    id: string;
    name: string;
    description: string | null;
    type: "PERSONAL" | "ORGANIZATION";
    ownerUserId: string | null;
    organizationId: string | null;
    defaultForUserId: string | null;
    version: number;
    updatedAt: Date;
  };
  role: WorkspaceRoleName;
}

/**
 * Loads a workspace and the caller's effective role. Returns null when the workspace does
 * not exist, is deleted, or the user has no access — callers must not distinguish these.
 * The workspace's ownership is always read from the database, never from client input.
 */
export async function getWorkspaceAccess(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceAccess | null> {
  const ws = await db().workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    select: {
      id: true,
      name: true,
      description: true,
      type: true,
      ownerUserId: true,
      organizationId: true,
      defaultForUserId: true,
      version: true,
      updatedAt: true,
      members: { where: { userId }, select: { role: true } },
      organization: {
        select: {
          deletedAt: true,
          members: { where: { userId }, select: { role: true } },
        },
      },
    },
  });
  if (!ws) return null;

  const role = resolveWorkspaceRole({
    userId,
    type: ws.type,
    ownerUserId: ws.ownerUserId,
    workspaceMemberRole: ws.members[0]?.role ?? null,
    organizationDeleted: ws.organization ? ws.organization.deletedAt !== null : null,
    organizationRole: ws.organization?.members[0]?.role ?? null,
  });
  if (!role) return null;

  return {
    role,
    workspace: {
      id: ws.id,
      name: ws.name,
      description: ws.description,
      type: ws.type,
      ownerUserId: ws.ownerUserId,
      organizationId: ws.organizationId,
      defaultForUserId: ws.defaultForUserId,
      version: ws.version,
      updatedAt: ws.updatedAt,
    },
  };
}

/**
 * Throws NOT_FOUND if the user cannot see the workspace and FORBIDDEN if they can see it
 * but the action is not allowed for their role.
 */
export async function requireWorkspacePermission(
  userId: string,
  workspaceId: string,
  action: WorkspaceAction,
): Promise<WorkspaceAccess> {
  const access = await getWorkspaceAccess(userId, workspaceId);
  if (!access) throw notFound("Workspace");
  if (!workspaceRoleCan(access.role, action)) throw forbidden();
  return access;
}
