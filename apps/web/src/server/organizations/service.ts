import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma } from "@post-woman/database";
import {
  ORG_ROLE_RANK,
  type OrganizationDetail,
  type OrganizationSummary,
  type OrgRoleName,
} from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { requireOrgPermission } from "@/server/authz/organization";
import { resolveWorkspaceRole } from "@/server/authz/resolve";
import { db } from "@/server/db";
import { AppError, notFound } from "@/server/errors";

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "org"
  );
}

export async function listOrganizations(userId: string): Promise<OrganizationSummary[]> {
  const rows = await db().organizationMember.findMany({
    where: { userId, organization: { deletedAt: null } },
    include: { organization: { include: { _count: { select: { members: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((m) => ({
    id: m.organization.id,
    name: m.organization.name,
    slug: m.organization.slug,
    logoUrl: m.organization.logoUrl,
    role: m.role,
    memberCount: m.organization._count.members,
  }));
}

/** Creates an organization with the creator as OWNER and a first shared workspace. */
export async function createOrganization(userId: string, input: { name: string; slug?: string }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug =
      input.slug && attempt === 0
        ? input.slug
        : `${slugify(input.slug ?? input.name)}-${randomBytes(3).toString("hex")}`;
    try {
      return await db().$transaction(async (tx) => {
        const org = await tx.organization.create({
          data: { name: input.name, slug, settings: {} },
        });
        await tx.organizationMember.create({
          data: { organizationId: org.id, userId, role: "OWNER" },
        });
        const ws = await tx.workspace.create({
          data: { name: "General", type: "ORGANIZATION", organizationId: org.id, settings: {} },
        });
        await recordActivity(tx, {
          actorUserId: userId,
          action: "organization.created",
          targetType: "organization",
          targetId: org.id,
          organizationId: org.id,
          metadata: { name: org.name },
        });
        await recordActivity(tx, {
          actorUserId: userId,
          action: "workspace.created",
          targetType: "workspace",
          targetId: ws.id,
          organizationId: org.id,
          workspaceId: ws.id,
          metadata: { name: ws.name },
        });
        return { id: org.id, slug: org.slug, defaultWorkspaceId: ws.id };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        if (input.slug && attempt === 0)
          throw new AppError("CONFLICT", "That organization URL name is already taken");
        continue;
      }
      throw err;
    }
  }
  throw new AppError("INTERNAL", "Could not create the organization");
}

export async function getOrganizationDetail(
  userId: string,
  organizationId: string,
): Promise<OrganizationDetail> {
  const access = await requireOrgPermission(userId, organizationId, "org:read");
  const [members, workspaces] = await Promise.all([
    db().organizationMember.findMany({
      where: { organizationId },
      include: { user: { select: { name: true, email: true } } },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    }),
    db().workspace.findMany({
      where: { organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        type: true,
        ownerUserId: true,
        members: { where: { userId }, select: { role: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const visible = workspaces.filter((w) =>
    resolveWorkspaceRole({
      userId,
      type: w.type,
      ownerUserId: w.ownerUserId,
      workspaceMemberRole: w.members[0]?.role ?? null,
      organizationDeleted: false,
      organizationRole: access.role,
    }),
  );
  return {
    ...access.organization,
    role: access.role,
    memberCount: members.length,
    members: members.map((m) => ({
      userId: m.userId,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      joinedAt: m.createdAt.toISOString(),
    })),
    workspaces: visible.map((w) => ({ id: w.id, name: w.name, description: w.description })),
  };
}

export async function updateOrganization(
  userId: string,
  organizationId: string,
  input: { name?: string; logoUrl?: string | null },
) {
  await requireOrgPermission(userId, organizationId, "org:update");
  await db().$transaction(async (tx) => {
    await tx.organization.update({
      where: { id: organizationId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl || null } : {}),
      },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "organization.updated",
      targetType: "organization",
      targetId: organizationId,
      organizationId,
      metadata: { fields: Object.keys(input) },
    });
  });
  return getOrganizationDetail(userId, organizationId);
}

/** Soft-deletes the organization (owner only, name confirmation). Its workspaces become inaccessible. */
export async function deleteOrganization(
  userId: string,
  organizationId: string,
  confirmName: string,
) {
  const access = await requireOrgPermission(userId, organizationId, "org:delete");
  if (confirmName !== access.organization.name)
    throw new AppError(
      "VALIDATION_FAILED",
      "Type the organization name exactly to confirm deletion",
    );
  await db().$transaction(async (tx) => {
    const now = new Date();
    await tx.organization.update({ where: { id: organizationId }, data: { deletedAt: now } });
    await tx.workspace.updateMany({
      where: { organizationId, deletedAt: null },
      data: { deletedAt: now },
    });
    await tx.invitation.updateMany({
      where: { organizationId, status: "PENDING" },
      data: { status: "REVOKED", pendingKey: null },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "organization.deleted",
      targetType: "organization",
      targetId: organizationId,
      organizationId,
      metadata: { name: access.organization.name },
    });
  });
}

/** Owner hands ownership to another member and becomes an ADMIN, atomically. */
export async function transferOwnership(
  userId: string,
  organizationId: string,
  targetUserId: string,
  confirmName: string,
) {
  const access = await requireOrgPermission(userId, organizationId, "org:transfer");
  if (confirmName !== access.organization.name)
    throw new AppError(
      "VALIDATION_FAILED",
      "Type the organization name exactly to confirm the transfer",
    );
  if (targetUserId === userId)
    throw new AppError("VALIDATION_FAILED", "You already own this organization");
  await db().$transaction(async (tx) => {
    const target = await tx.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: targetUserId } },
    });
    if (!target) throw notFound("Member");
    // Guard against a concurrent transfer: only proceed if we are still the owner.
    const demoted = await tx.organizationMember.updateMany({
      where: { organizationId, userId, role: "OWNER" },
      data: { role: "ADMIN" },
    });
    if (demoted.count !== 1)
      throw new AppError("CONFLICT", "Ownership changed in the meantime. Reload and try again.");
    await tx.organizationMember.update({ where: { id: target.id }, data: { role: "OWNER" } });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "organization.ownership_transferred",
      targetType: "user",
      targetId: targetUserId,
      organizationId,
      metadata: { from: userId, to: targetUserId },
    });
  });
}

/**
 * Role changes: the owner may set ADMIN/EDITOR/VIEWER on anyone but themselves; admins
 * may only manage EDITOR/VIEWER members and grant EDITOR/VIEWER.
 */
function assertCanManage(actorRole: OrgRoleName, targetRole: OrgRoleName, newRole?: OrgRoleName) {
  if (targetRole === "OWNER")
    throw new AppError(
      "FORBIDDEN",
      "The owner's role can only change through an ownership transfer",
    );
  if (actorRole !== "OWNER") {
    if (ORG_ROLE_RANK[targetRole] >= ORG_ROLE_RANK[actorRole])
      throw new AppError("FORBIDDEN", "You can only manage members with a lower role than yours");
    if (newRole && ORG_ROLE_RANK[newRole] >= ORG_ROLE_RANK[actorRole])
      throw new AppError("FORBIDDEN", "You can only grant roles lower than yours");
  }
}

export async function updateMemberRole(
  userId: string,
  organizationId: string,
  targetUserId: string,
  role: "ADMIN" | "EDITOR" | "VIEWER",
) {
  const access = await requireOrgPermission(userId, organizationId, "org:manage_members");
  const target = await db().organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: targetUserId } },
  });
  if (!target) throw notFound("Member");
  assertCanManage(access.role, target.role, role);
  await db().$transaction(async (tx) => {
    await tx.organizationMember.update({ where: { id: target.id }, data: { role } });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "organization.member_role_changed",
      targetType: "user",
      targetId: targetUserId,
      organizationId,
      metadata: { from: target.role, to: role },
    });
  });
}

/** Removes a member (or lets a member leave). The owner cannot leave without transferring. */
export async function removeMember(userId: string, organizationId: string, targetUserId: string) {
  const self = targetUserId === userId;
  const access = await requireOrgPermission(
    userId,
    organizationId,
    self ? "org:read" : "org:manage_members",
  );
  const target = await db().organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: targetUserId } },
  });
  if (!target) throw notFound("Member");
  if (self && target.role === "OWNER")
    throw new AppError("FORBIDDEN", "Transfer ownership before leaving the organization");
  if (!self) assertCanManage(access.role, target.role);
  await db().$transaction(async (tx) => {
    await tx.workspaceMember.deleteMany({
      where: { userId: targetUserId, workspace: { organizationId } },
    });
    await tx.organizationMember.delete({ where: { id: target.id } });
    await recordActivity(tx, {
      actorUserId: userId,
      action: self ? "organization.member_left" : "organization.member_removed",
      targetType: "user",
      targetId: targetUserId,
      organizationId,
      metadata: {},
    });
  });
}

export async function createOrgWorkspace(
  userId: string,
  organizationId: string,
  input: { name: string; description?: string },
) {
  await requireOrgPermission(userId, organizationId, "org:create_workspace");
  return db().$transaction(async (tx) => {
    const ws = await tx.workspace.create({
      data: {
        name: input.name,
        description: input.description || null,
        type: "ORGANIZATION",
        organizationId,
        settings: {},
      },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "workspace.created",
      targetType: "workspace",
      targetId: ws.id,
      organizationId,
      workspaceId: ws.id,
      metadata: { name: ws.name },
    });
    return { id: ws.id };
  });
}

export async function listOrgActivity(userId: string, organizationId: string, limit = 50) {
  await requireOrgPermission(userId, organizationId, "org:view_activity");
  const rows = await db().activityLog.findMany({
    where: { OR: [{ organizationId }, { workspace: { organizationId } }] },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 200),
    include: { actor: { select: { name: true } }, workspace: { select: { name: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    targetType: r.targetType,
    actorName: r.actor?.name ?? null,
    workspaceName: r.workspace?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}
