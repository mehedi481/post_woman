import "server-only";
import type {
  EnvironmentDetail,
  EnvironmentSummary,
  UpdateEnvironmentInput,
} from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { loadEnvironment } from "@/server/collections/access";
import { canReadSecrets, presentVariable } from "@/server/collections/secure-fields";
import { conflict } from "@/server/collections/service";
import { replaceVariables } from "@/server/collections/variables-store";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { createId } from "@/server/ids";
import { Prisma } from "@post-woman/database";

/** Each workspace has exactly one GLOBALS environment, created on demand. */
export async function ensureGlobals(workspaceId: string) {
  const existing = await db().environment.findFirst({
    where: { workspaceId, globalsKey: "globals" },
  });
  if (existing) return existing;
  try {
    return await db().environment.create({
      data: {
        id: createId(),
        workspaceId,
        name: "Globals",
        kind: "GLOBALS",
        globalsKey: "globals",
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return db().environment.findFirstOrThrow({ where: { workspaceId, globalsKey: "globals" } });
    }
    throw err;
  }
}

export async function listEnvironments(
  userId: string,
  workspaceId: string,
): Promise<EnvironmentSummary[]> {
  await requireWorkspacePermission(userId, workspaceId, "resource:read");
  await ensureGlobals(workspaceId);
  const envs = await db().environment.findMany({
    where: { workspaceId, deletedAt: null },
    orderBy: [{ kind: "desc" }, { name: "asc" }],
    include: { _count: { select: { variables: true } } },
  });
  return envs.map((e) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    version: e.version,
    variableCount: e._count.variables,
  }));
}

export async function createEnvironment(
  userId: string,
  workspaceId: string,
  name: string,
): Promise<EnvironmentSummary> {
  await requireWorkspacePermission(userId, workspaceId, "resource:write");
  return db().$transaction(async (tx) => {
    const e = await tx.environment.create({ data: { id: createId(), workspaceId, name } });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "environment.created",
      targetType: "environment",
      targetId: e.id,
      workspaceId,
      metadata: { name },
    });
    return { id: e.id, name: e.name, kind: e.kind, version: e.version, variableCount: 0 };
  });
}

export async function getEnvironmentDetail(userId: string, id: string): Promise<EnvironmentDetail> {
  const { environment, access } = await loadEnvironment(userId, id, "resource:read");
  const vars = await db().environmentVariable.findMany({
    where: { environmentId: id },
    orderBy: { position: "asc" },
    include: { currentValues: { where: { userId }, select: { valueEnc: true } } },
  });
  return {
    id: environment.id,
    name: environment.name,
    kind: environment.kind,
    version: environment.version,
    variableCount: vars.length,
    variables: vars.map((v) => presentVariable(v, access.role, userId, environment.workspaceId)),
  };
}

export async function updateEnvironment(
  userId: string,
  id: string,
  input: UpdateEnvironmentInput,
): Promise<EnvironmentDetail> {
  const onlyCurrentValues = input.name === undefined;
  const { environment, access } = await loadEnvironment(
    userId,
    id,
    onlyCurrentValues ? "resource:read" : "resource:write",
  );
  const canWrite = access.role !== "VIEWER";
  if (input.name !== undefined && environment.kind === "GLOBALS") {
    throw new AppError("VALIDATION_FAILED", "The Globals environment cannot be renamed");
  }
  await db().$transaction(async (tx) => {
    if (canWrite) {
      const res = await tx.environment.updateMany({
        where: { id, deletedAt: null, version: input.expectedVersion },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          version: { increment: 1 },
        },
      });
      if (res.count === 0) throw conflict("environment");
    }
    if (input.variables) {
      await replaceVariables(tx, { kind: "environment", environmentId: id }, input.variables, {
        workspaceId: environment.workspaceId,
        userId,
        canWriteShared: canWrite && canReadSecrets(access.role),
      });
    }
    if (canWrite) {
      await recordActivity(tx, {
        actorUserId: userId,
        action: "environment.updated",
        targetType: "environment",
        targetId: id,
        workspaceId: environment.workspaceId,
        metadata: { name: input.name ?? environment.name },
      });
    }
  });
  return getEnvironmentDetail(userId, id);
}

export async function deleteEnvironment(userId: string, id: string) {
  const { environment } = await loadEnvironment(userId, id, "resource:write");
  if (environment.kind === "GLOBALS")
    throw new AppError("VALIDATION_FAILED", "The Globals environment cannot be deleted");
  await db().$transaction(async (tx) => {
    await tx.environment.update({ where: { id }, data: { deletedAt: new Date() } });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "environment.deleted",
      targetType: "environment",
      targetId: id,
      workspaceId: environment.workspaceId,
      metadata: { name: environment.name },
    });
  });
}
