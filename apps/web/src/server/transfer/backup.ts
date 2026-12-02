import "server-only";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  backupSchema,
  measureItems,
  type BackupPreview,
  type NativeItem,
  type WorkspaceBackup,
} from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { canReadSecrets, variableInitialValue } from "@/server/collections/secure-fields";
import { aad, encrypt } from "@/server/crypto";
import { db } from "@/server/db";
import { ensureGlobals } from "@/server/environments/service";
import { AppError } from "@/server/errors";
import { createId } from "@/server/ids";
import { buildNativeCollection, writeNativeCollection } from "./native";

/** Complete workspace export: collections (folders, requests, scripts, auth), environments, variables. */
export async function createBackup(
  userId: string,
  workspaceId: string,
  includeSecrets: boolean,
): Promise<WorkspaceBackup> {
  const access = await requireWorkspacePermission(userId, workspaceId, "resource:read");
  if (includeSecrets && !canReadSecrets(access.role))
    throw new AppError("FORBIDDEN", "You are not allowed to export secret values");
  await ensureGlobals(workspaceId);
  const [collections, environments] = await Promise.all([
    db().collection.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { position: "asc" },
      select: { id: true },
    }),
    db().environment.findMany({
      where: { workspaceId, deletedAt: null },
      include: { variables: { orderBy: { position: "asc" } } },
      orderBy: [{ kind: "desc" }, { name: "asc" }],
    }),
  ]);
  const native = [];
  for (const c of collections)
    native.push(await buildNativeCollection(c.id, workspaceId, includeSecrets));
  await db().activityLog.create({
    data: {
      actorUserId: userId,
      action: "workspace.backup_created",
      targetType: "workspace",
      targetId: workspaceId,
      workspaceId,
      metadata: { includeSecrets },
    },
  });
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    secretsIncluded: includeSecrets,
    workspace: { name: access.workspace.name, description: access.workspace.description },
    collections: native,
    environments: environments.map((e) => ({
      name: e.name,
      kind: e.kind,
      variables: e.variables.map((v) => ({
        key: v.key,
        value: v.isSecret && !includeSecrets ? "" : variableInitialValue(v, workspaceId),
        isSecret: v.isSecret,
        enabled: v.enabled,
        ...(v.description ? { description: v.description } : {}),
      })),
    })),
  };
}

function parseBackup(data: unknown): WorkspaceBackup {
  if (
    !data ||
    typeof data !== "object" ||
    (data as { format?: unknown }).format !== BACKUP_FORMAT
  ) {
    throw new AppError("VALIDATION_FAILED", "This is not a POST_WOMAN backup file");
  }
  const version = (data as { version?: unknown }).version;
  if (typeof version !== "number" || version > BACKUP_VERSION) {
    throw new AppError(
      "VALIDATION_FAILED",
      `Backup version ${String(version)} is not supported by this server (supports up to ${BACKUP_VERSION}). Upgrade POST_WOMAN to restore it.`,
    );
  }
  const r = backupSchema.safeParse(data);
  if (!r.success)
    throw new AppError(
      "VALIDATION_FAILED",
      "The backup file is invalid or corrupted",
      r.error.issues.slice(0, 10),
    );
  return r.data;
}

function countItems(items: NativeItem[]) {
  let requests = 0;
  let folders = 0;
  for (const it of items) {
    if (it.type === "folder") {
      folders++;
      const c = countItems(it.items);
      requests += c.requests;
      folders += c.folders;
    } else requests++;
  }
  return { requests, folders };
}

/** Validates a backup and summarizes it without writing anything. */
export async function previewBackup(
  userId: string,
  workspaceId: string,
  data: unknown,
): Promise<BackupPreview> {
  await requireWorkspacePermission(userId, workspaceId, "resource:write");
  const b = parseBackup(data);
  return {
    version: b.version,
    compatible: true,
    exportedAt: b.exportedAt,
    workspaceName: b.workspace.name,
    secretsIncluded: b.secretsIncluded,
    collections: b.collections.map((c) => ({ name: c.name, ...countItems(c.items) })),
    environments: b.environments.map((e) => ({
      name: e.name,
      kind: e.kind,
      variables: e.variables.length,
    })),
  };
}

/**
 * Restores a backup. "merge" adds everything alongside existing data; "replace" soft-deletes
 * existing collections and environments first and requires the workspace name as
 * confirmation. Runs in a single transaction: all or nothing.
 */
export async function restoreBackup(
  userId: string,
  workspaceId: string,
  data: unknown,
  mode: "merge" | "replace",
  confirmName?: string,
) {
  const access = await requireWorkspacePermission(
    userId,
    workspaceId,
    mode === "replace" ? "workspace:update" : "resource:write",
  );
  const b = parseBackup(data);
  if (mode === "replace" && confirmName !== access.workspace.name) {
    throw new AppError(
      "VALIDATION_FAILED",
      "Type the workspace name exactly to confirm replacing its data",
    );
  }
  const total = b.collections.reduce((n, c) => n + measureItems(c.items).count, 0);
  if (total > 20_000)
    throw new AppError("VALIDATION_FAILED", `The backup is too large (${total} items)`);
  const globals = await ensureGlobals(workspaceId);

  return db().$transaction(
    async (tx) => {
      const now = new Date();
      if (mode === "replace") {
        await tx.collection.updateMany({
          where: { workspaceId, deletedAt: null },
          data: { deletedAt: now },
        });
        await tx.environment.updateMany({
          where: { workspaceId, deletedAt: null, kind: "STANDARD" },
          data: { deletedAt: now },
        });
        await tx.environmentVariable.deleteMany({ where: { environmentId: globals.id } });
      }
      const last = await tx.collection.aggregate({
        where: { workspaceId, deletedAt: null },
        _max: { position: true },
      });
      let pos = (last._max.position ?? -1) + 1;
      for (const c of b.collections) await writeNativeCollection(tx, workspaceId, userId, c, pos++);

      for (const e of b.environments) {
        let envId: string;
        let offset = 0;
        if (e.kind === "GLOBALS") {
          envId = globals.id;
          const existing = await tx.environmentVariable.findMany({
            where: { environmentId: envId },
            select: { key: true },
          });
          const taken = new Set(existing.map((v) => v.key));
          offset = existing.length;
          e.variables = e.variables.filter((v) => !taken.has(v.key)); // merge: existing globals win
        } else {
          envId = createId();
          await tx.environment.create({ data: { id: envId, workspaceId, name: e.name } });
        }
        const seen = new Set<string>();
        for (const [i, v] of e.variables.entries()) {
          if (seen.has(v.key)) continue;
          seen.add(v.key);
          await tx.environmentVariable.create({
            data: {
              id: createId(),
              environmentId: envId,
              key: v.key,
              initialValue: v.isSecret ? null : v.value,
              initialValueEnc: v.isSecret ? encrypt(v.value, aad.variable(workspaceId)) : null,
              isSecret: v.isSecret,
              enabled: v.enabled,
              description: v.description ?? null,
              position: offset + i,
            },
          });
        }
      }
      await recordActivity(tx, {
        actorUserId: userId,
        action: "workspace.backup_restored",
        targetType: "workspace",
        targetId: workspaceId,
        workspaceId,
        metadata: { mode, collections: b.collections.length, environments: b.environments.length },
      });
      return { collections: b.collections.length, environments: b.environments.length };
    },
    { timeout: 120_000 },
  );
}
