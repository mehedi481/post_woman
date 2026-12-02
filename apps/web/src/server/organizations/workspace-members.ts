import "server-only";
import { ORG_ROLE_RANK, type WorkspaceMemberView } from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { resolveWorkspaceRole } from "@/server/authz/resolve";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { db } from "@/server/db";
import { AppError, notFound } from "@/server/errors";

/** Members of an organization workspace: explicit memberships plus implicit org owners/admins. */
export async function listWorkspaceMembers(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceMemberView[]> {
  const access = await requireWorkspacePermission(userId, workspaceId, "workspace:read");
  const ws = access.workspace;
  if (ws.type !== "ORGANIZATION" || !ws.organizationId) {
    const owner = await db().user.findUniqueOrThrow({
      where: { id: ws.ownerUserId! },
      select: { id: true, name: true, email: true },
    });
    return [
      {
        userId: owner.id,
        name: owner.name,
        email: owner.email,
        orgRole: "OWNER",
        workspaceRole: "OWNER",
        effectiveRole: "OWNER",
        implicit: false,
      },
    ];
  }
  const [orgMembers, wsMembers] = await Promise.all([
    db().organizationMember.findMany({
      where: { organizationId: ws.organizationId },
      include: { user: { select: { name: true, email: true } } },
    }),
    db().workspaceMember.findMany({ where: { workspaceId } }),
  ]);
  const wsRole = new Map(wsMembers.map((m) => [m.userId, m.role]));
  return orgMembers
    .map((m) => {
      const workspaceRole = wsRole.get(m.userId) ?? null;
      const effectiveRole = resolveWorkspaceRole({
        userId: m.userId,
        type: "ORGANIZATION",
        ownerUserId: null,
        workspaceMemberRole: workspaceRole,
        organizationDeleted: false,
        organizationRole: m.role,
      });
      return {
        userId: m.userId,
        name: m.user.name,
        email: m.user.email,
        orgRole: m.role,
        workspaceRole,
        effectiveRole,
        implicit: m.role === "OWNER" || m.role === "ADMIN",
      };
    })
    .sort(
      (a, b) => ORG_ROLE_RANK[b.orgRole] - ORG_ROLE_RANK[a.orgRole] || a.name.localeCompare(b.name),
    );
}

export async function setWorkspaceMember(
  userId: string,
  workspaceId: string,
  targetUserId: string,
  role: "ADMIN" | "EDITOR" | "VIEWER",
) {
  const access = await requireWorkspacePermission(userId, workspaceId, "workspace:manage_members");
  const ws = access.workspace;
  if (ws.type !== "ORGANIZATION" || !ws.organizationId)
    throw new AppError("VALIDATION_FAILED", "Personal workspaces cannot have other members");
  const orgMember = await db().organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: ws.organizationId, userId: targetUserId } },
  });
  if (!orgMember)
    throw new AppError(
      "VALIDATION_FAILED",
      "Only members of the organization can be added. Invite them to the organization first.",
    );
  if (orgMember.role === "OWNER" || orgMember.role === "ADMIN")
    throw new AppError(
      "VALIDATION_FAILED",
      "Organization owners and admins already have access to every workspace",
    );
  if (ORG_ROLE_RANK[role] > ORG_ROLE_RANK[orgMember.role]) {
    throw new AppError(
      "VALIDATION_FAILED",
      `This member is an organization ${orgMember.role.toLowerCase()}; their workspace role cannot exceed that`,
    );
  }
  await db().$transaction(async (tx) => {
    await tx.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
      update: { role },
      create: { workspaceId, userId: targetUserId, role },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "workspace.member_set",
      targetType: "user",
      targetId: targetUserId,
      workspaceId,
      organizationId: ws.organizationId,
      metadata: { role },
    });
  });
}

export async function removeWorkspaceMember(
  userId: string,
  workspaceId: string,
  targetUserId: string,
) {
  const access = await requireWorkspacePermission(userId, workspaceId, "workspace:manage_members");
  if (access.workspace.type !== "ORGANIZATION")
    throw new AppError("VALIDATION_FAILED", "Personal workspaces cannot have other members");
  const existing = await db().workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
  });
  if (!existing) throw notFound("Workspace member");
  await db().$transaction(async (tx) => {
    await tx.workspaceMember.delete({ where: { id: existing.id } });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "workspace.member_removed",
      targetType: "user",
      targetId: targetUserId,
      workspaceId,
      organizationId: access.workspace.organizationId,
      metadata: {},
    });
  });
}
