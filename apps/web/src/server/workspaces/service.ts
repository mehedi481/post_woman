import "server-only";
import type {
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
  WorkspaceRoleName,
  WorkspaceSummary,
} from "@post-woman/shared";
import { Prisma } from "@post-woman/database";
import { recordActivity } from "@/server/activity";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { resolveWorkspaceRole } from "@/server/authz/resolve";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";

const DEFAULT_SETTINGS = {} satisfies Prisma.InputJsonObject;

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/**
 * Creates the user's default personal workspace (with OWNER membership) if it does not
 * exist yet. Idempotent and race-safe through the unique `defaultForUserId` column.
 */
export async function provisionDefaultWorkspace(user: { id: string; name: string }) {
  const existing = await db().workspace.findUnique({ where: { defaultForUserId: user.id } });
  if (existing) return existing;
  try {
    return await db().$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: {
          name: "My Workspace",
          type: "PERSONAL",
          ownerUserId: user.id,
          defaultForUserId: user.id,
          settings: DEFAULT_SETTINGS,
          members: { create: { userId: user.id, role: "OWNER" } },
        },
      });
      await recordActivity(tx, {
        actorUserId: user.id,
        action: "workspace.created",
        targetType: "workspace",
        targetId: ws.id,
        workspaceId: ws.id,
        metadata: { personal: true, default: true },
      });
      return ws;
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      const ws = await db().workspace.findUnique({ where: { defaultForUserId: user.id } });
      if (ws) return ws;
    }
    throw err;
  }
}

/** Repairs users whose provisioning hook failed. Cheap when the workspace exists. */
export async function ensureDefaultWorkspace(user: { id: string; name: string }) {
  return provisionDefaultWorkspace(user);
}

function summarySelect(userId: string) {
  return {
    id: true,
    name: true,
    description: true,
    type: true,
    ownerUserId: true,
    defaultForUserId: true,
    version: true,
    updatedAt: true,
    members: { where: { userId }, select: { role: true } },
    organization: {
      select: {
        id: true,
        name: true,
        deletedAt: true,
        members: { where: { userId }, select: { role: true } },
      },
    },
  } satisfies Prisma.WorkspaceSelect;
}

type SummaryRow = Prisma.WorkspaceGetPayload<{ select: ReturnType<typeof summarySelect> }>;

function toSummary(userId: string, ws: SummaryRow): WorkspaceSummary | null {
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
    id: ws.id,
    name: ws.name,
    description: ws.description,
    type: ws.type,
    role,
    isDefault: ws.defaultForUserId === userId,
    organization: ws.organization ? { id: ws.organization.id, name: ws.organization.name } : null,
    version: ws.version,
    updatedAt: ws.updatedAt.toISOString(),
  };
}

/**
 * All workspaces the user can access: those with a membership row, plus every workspace
 * of organizations where the user is OWNER/ADMIN. Each candidate is re-checked through
 * the same role resolution used for single-workspace access.
 */
export async function listWorkspacesForUser(userId: string): Promise<WorkspaceSummary[]> {
  const rows = await db().workspace.findMany({
    where: {
      deletedAt: null,
      OR: [
        { members: { some: { userId } } },
        {
          type: "ORGANIZATION",
          organization: {
            deletedAt: null,
            members: { some: { userId, role: { in: ["OWNER", "ADMIN"] } } },
          },
        },
      ],
    },
    select: summarySelect(userId),
    orderBy: [{ type: "asc" }, { createdAt: "asc" }],
  });
  const out: WorkspaceSummary[] = [];
  for (const row of rows) {
    const s = toSummary(userId, row);
    if (s) out.push(s);
  }
  // Default personal workspace first.
  return out.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

export async function getWorkspaceSummary(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceSummary | null> {
  const row = await db().workspace.findFirst({
    where: { id: workspaceId, deletedAt: null },
    select: summarySelect(userId),
  });
  return row ? toSummary(userId, row) : null;
}

export async function createPersonalWorkspace(
  userId: string,
  input: CreateWorkspaceInput,
): Promise<WorkspaceSummary> {
  const ws = await db().$transaction(async (tx) => {
    const created = await tx.workspace.create({
      data: {
        name: input.name,
        description: input.description || null,
        type: "PERSONAL",
        ownerUserId: userId,
        settings: DEFAULT_SETTINGS,
        members: { create: { userId, role: "OWNER" } },
      },
      select: summarySelect(userId),
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "workspace.created",
      targetType: "workspace",
      targetId: created.id,
      workspaceId: created.id,
      metadata: { personal: true },
    });
    return created;
  });
  const summary = toSummary(userId, ws);
  if (!summary) throw new AppError("INTERNAL", "Workspace creation failed");
  return summary;
}

export async function updateWorkspace(
  userId: string,
  workspaceId: string,
  input: UpdateWorkspaceInput,
): Promise<WorkspaceSummary> {
  await requireWorkspacePermission(userId, workspaceId, "workspace:update");

  const data: Prisma.WorkspaceUpdateManyMutationInput = { version: { increment: 1 } };
  if (input.name !== undefined) data.name = input.name;
  if (input.description !== undefined) data.description = input.description || null;

  await db().$transaction(async (tx) => {
    // Optimistic concurrency (ADR-008): only update if nobody changed it meanwhile.
    const res = await tx.workspace.updateMany({
      where: { id: workspaceId, deletedAt: null, version: input.expectedVersion },
      data,
    });
    if (res.count === 0) {
      throw new AppError(
        "CONFLICT",
        "This workspace was changed by someone else. Reload to see the latest version.",
      );
    }
    await recordActivity(tx, {
      actorUserId: userId,
      action: "workspace.updated",
      targetType: "workspace",
      targetId: workspaceId,
      workspaceId,
      metadata: { fields: Object.keys(data).filter((k) => k !== "version") },
    });
  });

  const summary = await getWorkspaceSummary(userId, workspaceId);
  if (!summary) throw new AppError("INTERNAL", "Workspace update failed");
  return summary;
}

/** Soft-deletes a workspace. The default personal workspace cannot be deleted. */
export async function deleteWorkspace(userId: string, workspaceId: string): Promise<void> {
  const access = await requireWorkspacePermission(userId, workspaceId, "workspace:delete");
  if (access.workspace.defaultForUserId) {
    throw new AppError("FORBIDDEN", "Your default personal workspace cannot be deleted.");
  }
  await db().$transaction(async (tx) => {
    await tx.workspace.update({
      where: { id: workspaceId },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "workspace.deleted",
      targetType: "workspace",
      targetId: workspaceId,
      workspaceId,
      metadata: {},
    });
  });
}

export type { WorkspaceRoleName };
