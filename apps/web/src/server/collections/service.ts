import "server-only";
import type { Prisma } from "@post-woman/database";
import {
  containerScriptsSchema,
  unredactAuth,
  type CollectionDetail,
  type FolderDetail,
  type MoveInput,
  type UpdateCollectionInput,
  type UpdateFolderInput,
  type WorkspaceTree,
} from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { db } from "@/server/db";
import { AppError, notFound } from "@/server/errors";
import { createId } from "@/server/ids";
import { folderChain, loadCollection, loadFolder } from "./access";
import {
  canReadSecrets,
  decryptContainerAuth,
  encryptContainerAuth,
  presentAuth,
  presentVariable,
} from "./secure-fields";
import { replaceVariables } from "./variables-store";

const MAX_FOLDER_DEPTH = 16;
const EMPTY_SCRIPTS = { preRequest: "", test: "" };

export function conflict(what: string) {
  return new AppError(
    "CONFLICT",
    `This ${what} was changed by someone else. Reload to get the latest version.`,
  );
}

// ── Tree ───────────────────────────────────────────────────

export async function getWorkspaceTree(
  userId: string,
  workspaceId: string,
): Promise<WorkspaceTree> {
  await requireWorkspacePermission(userId, workspaceId, "resource:read");
  const [collections, folders, requests] = await Promise.all([
    db().collection.findMany({
      where: { workspaceId, deletedAt: null },
      select: { id: true, name: true, position: true, version: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
    db().folder.findMany({
      where: { workspaceId, deletedAt: null, collection: { deletedAt: null } },
      select: {
        id: true,
        name: true,
        collectionId: true,
        parentFolderId: true,
        position: true,
        version: true,
      },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
    db().request.findMany({
      where: { workspaceId, deletedAt: null, collection: { deletedAt: null } },
      select: {
        id: true,
        name: true,
        method: true,
        collectionId: true,
        folderId: true,
        position: true,
      },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    }),
  ]);
  // Hide descendants of soft-deleted folders.
  const liveFolders = new Set(folders.map((f) => f.id));
  const visibleFolders = folders.filter((f) => {
    let p = f.parentFolderId;
    const byId = new Map(folders.map((x) => [x.id, x]));
    for (let i = 0; p && i < 32; i++) {
      if (!liveFolders.has(p)) return false;
      p = byId.get(p)?.parentFolderId ?? null;
    }
    return true;
  });
  const visibleFolderIds = new Set(visibleFolders.map((f) => f.id));
  return {
    collections,
    folders: visibleFolders,
    requests: requests.filter((r) => r.folderId === null || visibleFolderIds.has(r.folderId)),
  };
}

// ── Collections ────────────────────────────────────────────

export async function createCollection(
  userId: string,
  workspaceId: string,
  input: { name: string; description?: string },
) {
  await requireWorkspacePermission(userId, workspaceId, "resource:write");
  return db().$transaction(async (tx) => {
    const last = await tx.collection.aggregate({
      where: { workspaceId, deletedAt: null },
      _max: { position: true },
    });
    const c = await tx.collection.create({
      data: {
        id: createId(),
        workspaceId,
        name: input.name,
        description: input.description || null,
        scripts: EMPTY_SCRIPTS,
        position: (last._max.position ?? -1) + 1,
        createdById: userId,
      },
      select: { id: true, name: true, position: true, version: true },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "collection.created",
      targetType: "collection",
      targetId: c.id,
      workspaceId,
      metadata: { name: c.name },
    });
    return c;
  });
}

export async function getCollectionDetail(userId: string, id: string): Promise<CollectionDetail> {
  const { collection, access } = await loadCollection(userId, id, "resource:read");
  const vars = await db().collectionVariable.findMany({
    where: { collectionId: id },
    orderBy: { position: "asc" },
    include: { currentValues: { where: { userId }, select: { valueEnc: true } } },
  });
  const auth = decryptContainerAuth(collection.authConfigEnc, collection.workspaceId);
  const presented = presentAuth(auth.type === "inherit" ? { type: "none" } : auth, access.role);
  return {
    id: collection.id,
    name: collection.name,
    description: collection.description,
    ...presented,
    scripts: containerScriptsSchema.parse(collection.scripts),
    variables: vars.map((v) => presentVariable(v, access.role, userId, collection.workspaceId)),
    version: collection.version,
  };
}

export async function updateCollection(
  userId: string,
  id: string,
  input: UpdateCollectionInput,
): Promise<CollectionDetail> {
  // Users without write access may still save their own current values for collection variables.
  const onlyCurrentValues =
    input.name === undefined &&
    input.description === undefined &&
    input.auth === undefined &&
    input.scripts === undefined &&
    input.variables !== undefined;
  const { collection, access } = await loadCollection(
    userId,
    id,
    onlyCurrentValues ? "resource:read" : "resource:write",
  );
  const canWrite = access.role !== "VIEWER";
  await db().$transaction(async (tx) => {
    if (canWrite) {
      const data: Prisma.CollectionUpdateManyMutationInput = { version: { increment: 1 } };
      if (input.name !== undefined) data.name = input.name;
      if (input.description !== undefined) data.description = input.description || null;
      if (input.scripts !== undefined) data.scripts = input.scripts;
      if (input.auth !== undefined) {
        const stored = decryptContainerAuth(collection.authConfigEnc, collection.workspaceId);
        const auth = canReadSecrets(access.role) ? input.auth : unredactAuth(input.auth, stored);
        data.authConfigEnc = encryptContainerAuth(auth, collection.workspaceId);
      }
      const res = await tx.collection.updateMany({
        where: { id, deletedAt: null, version: input.expectedVersion },
        data,
      });
      if (res.count === 0) throw conflict("collection");
    }
    if (input.variables) {
      await replaceVariables(tx, { kind: "collection", collectionId: id }, input.variables, {
        workspaceId: collection.workspaceId,
        userId,
        canWriteShared: canWrite && canReadSecrets(access.role),
      });
    }
    if (canWrite) {
      await recordActivity(tx, {
        actorUserId: userId,
        action: "collection.updated",
        targetType: "collection",
        targetId: id,
        workspaceId: collection.workspaceId,
        metadata: { fields: Object.keys(input).filter((k) => k !== "expectedVersion") },
      });
    }
  });
  return getCollectionDetail(userId, id);
}

export async function deleteCollection(userId: string, id: string) {
  const { collection } = await loadCollection(userId, id, "resource:write");
  await db().$transaction(async (tx) => {
    await tx.collection.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "collection.deleted",
      targetType: "collection",
      targetId: id,
      workspaceId: collection.workspaceId,
      metadata: { name: collection.name },
    });
  });
}

/** Deep-copies a collection (folders, requests, variables) within the same workspace. */
export async function duplicateCollection(userId: string, id: string) {
  const { collection } = await loadCollection(userId, id, "resource:write");
  const [folders, requests, vars] = await Promise.all([
    db().folder.findMany({ where: { collectionId: id, deletedAt: null } }),
    db().request.findMany({ where: { collectionId: id, deletedAt: null } }),
    db().collectionVariable.findMany({ where: { collectionId: id } }),
  ]);
  return db().$transaction(async (tx) => {
    const last = await tx.collection.aggregate({
      where: { workspaceId: collection.workspaceId, deletedAt: null },
      _max: { position: true },
    });
    const newId = createId();
    await tx.collection.create({
      data: {
        id: newId,
        workspaceId: collection.workspaceId,
        name: `${collection.name} (copy)`.slice(0, 200),
        description: collection.description,
        // Same workspace ⇒ same AAD ⇒ ciphertext can be copied as-is.
        authConfigEnc: collection.authConfigEnc,
        scripts: collection.scripts ?? EMPTY_SCRIPTS,
        position: (last._max.position ?? -1) + 1,
        createdById: userId,
      },
    });
    const folderMap = new Map(folders.map((f) => [f.id, createId()]));
    // Insert parents before children.
    const ordered = [...folders].sort((a, b) => depthOf(a.id, folders) - depthOf(b.id, folders));
    for (const f of ordered) {
      if (f.parentFolderId && !folderMap.has(f.parentFolderId)) continue; // parent deleted
      await tx.folder.create({
        data: {
          id: folderMap.get(f.id)!,
          workspaceId: f.workspaceId,
          collectionId: newId,
          parentFolderId: f.parentFolderId ? folderMap.get(f.parentFolderId)! : null,
          name: f.name,
          authConfigEnc: f.authConfigEnc,
          scripts: f.scripts ?? EMPTY_SCRIPTS,
          position: f.position,
        },
      });
    }
    for (const r of requests) {
      if (r.folderId && !folderMap.has(r.folderId)) continue;
      const {
        id: _old,
        collectionId: _c,
        folderId,
        createdAt: _ca,
        updatedAt: _ua,
        version: _v,
        deletedAt: _d,
        ...rest
      } = r;
      void _old;
      void _c;
      void _ca;
      void _ua;
      void _v;
      void _d;
      await tx.request.create({
        data: {
          ...rest,
          params: rest.params ?? [],
          headers: rest.headers ?? [],
          body: rest.body ?? { mode: "none" },
          settings: rest.settings ?? {},
          scripts: rest.scripts ?? EMPTY_SCRIPTS,
          id: createId(),
          collectionId: newId,
          folderId: folderId ? folderMap.get(folderId)! : null,
          createdById: userId,
          updatedById: userId,
        },
      });
    }
    for (const v of vars) {
      await tx.collectionVariable.create({
        data: {
          id: createId(),
          collectionId: newId,
          key: v.key,
          initialValue: v.initialValue,
          initialValueEnc: v.initialValueEnc,
          isSecret: v.isSecret,
          enabled: v.enabled,
          description: v.description,
          position: v.position,
        },
      });
    }
    await recordActivity(tx, {
      actorUserId: userId,
      action: "collection.duplicated",
      targetType: "collection",
      targetId: newId,
      workspaceId: collection.workspaceId,
      metadata: { from: id },
    });
    return { id: newId };
  });
}

function depthOf(id: string, folders: { id: string; parentFolderId: string | null }[]): number {
  const byId = new Map(folders.map((f) => [f.id, f]));
  let d = 0;
  let p = byId.get(id)?.parentFolderId ?? null;
  while (p && d < 64) {
    d++;
    p = byId.get(p)?.parentFolderId ?? null;
  }
  return d;
}

// ── Folders ────────────────────────────────────────────────

export async function createFolder(
  userId: string,
  collectionId: string,
  input: { name: string; parentFolderId?: string | null },
) {
  const { collection } = await loadCollection(userId, collectionId, "resource:write");
  const parentId = input.parentFolderId ?? null;
  if (parentId) {
    const parent = await db().folder.findFirst({
      where: { id: parentId, collectionId, deletedAt: null },
    });
    if (!parent) throw notFound("Parent folder");
    if ((await folderChain(parentId)).length >= MAX_FOLDER_DEPTH) {
      throw new AppError(
        "VALIDATION_FAILED",
        `Folders can be nested at most ${MAX_FOLDER_DEPTH} levels deep`,
      );
    }
  }
  return db().$transaction(async (tx) => {
    const last = await tx.folder.aggregate({
      where: { collectionId, parentFolderId: parentId, deletedAt: null },
      _max: { position: true },
    });
    const f = await tx.folder.create({
      data: {
        id: createId(),
        workspaceId: collection.workspaceId,
        collectionId,
        parentFolderId: parentId,
        name: input.name,
        scripts: EMPTY_SCRIPTS,
        position: (last._max.position ?? -1) + 1,
      },
      select: {
        id: true,
        name: true,
        collectionId: true,
        parentFolderId: true,
        position: true,
        version: true,
      },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "folder.created",
      targetType: "folder",
      targetId: f.id,
      workspaceId: collection.workspaceId,
      metadata: { name: f.name },
    });
    return f;
  });
}

export async function getFolderDetail(userId: string, id: string): Promise<FolderDetail> {
  const { folder, access } = await loadFolder(userId, id, "resource:read");
  const auth = decryptContainerAuth(folder.authConfigEnc, folder.workspaceId);
  return {
    id: folder.id,
    name: folder.name,
    collectionId: folder.collectionId,
    parentFolderId: folder.parentFolderId,
    ...presentAuth(auth, access.role),
    scripts: containerScriptsSchema.parse(folder.scripts),
    version: folder.version,
  };
}

export async function updateFolder(
  userId: string,
  id: string,
  input: UpdateFolderInput,
): Promise<FolderDetail> {
  const { folder, access } = await loadFolder(userId, id, "resource:write");
  await db().$transaction(async (tx) => {
    const data: Prisma.FolderUpdateManyMutationInput = { version: { increment: 1 } };
    if (input.name !== undefined) data.name = input.name;
    if (input.scripts !== undefined) data.scripts = input.scripts;
    if (input.auth !== undefined) {
      const stored = decryptContainerAuth(folder.authConfigEnc, folder.workspaceId);
      const auth = canReadSecrets(access.role) ? input.auth : unredactAuth(input.auth, stored);
      data.authConfigEnc =
        auth.type === "inherit" ? null : encryptContainerAuth(auth, folder.workspaceId);
    }
    const res = await tx.folder.updateMany({
      where: { id, deletedAt: null, version: input.expectedVersion },
      data,
    });
    if (res.count === 0) throw conflict("folder");
    await recordActivity(tx, {
      actorUserId: userId,
      action: "folder.updated",
      targetType: "folder",
      targetId: id,
      workspaceId: folder.workspaceId,
      metadata: { fields: Object.keys(input).filter((k) => k !== "expectedVersion") },
    });
  });
  return getFolderDetail(userId, id);
}

export async function deleteFolder(userId: string, id: string) {
  const { folder } = await loadFolder(userId, id, "resource:write");
  await db().$transaction(async (tx) => {
    await tx.folder.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "folder.deleted",
      targetType: "folder",
      targetId: id,
      workspaceId: folder.workspaceId,
      metadata: { name: folder.name },
    });
  });
}

// ── Move (drag and drop) ───────────────────────────────────

export async function moveItem(userId: string, workspaceId: string, input: MoveInput) {
  await requireWorkspacePermission(userId, workspaceId, "resource:write");
  const target = await db().collection.findFirst({
    where: { id: input.collectionId, workspaceId, deletedAt: null },
  });
  if (!target) throw notFound("Collection");
  if (input.folderId) {
    const f = await db().folder.findFirst({
      where: { id: input.folderId, collectionId: input.collectionId, deletedAt: null },
    });
    if (!f) throw notFound("Folder");
  }

  await db().$transaction(async (tx) => {
    if (input.kind === "request") {
      const item = await tx.request.findFirst({
        where: { id: input.id, workspaceId, deletedAt: null },
      });
      if (!item) throw notFound("Request");
      const siblings = await tx.request.findMany({
        where: {
          collectionId: input.collectionId,
          folderId: input.folderId,
          deletedAt: null,
          NOT: { id: input.id },
        },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      const order = insertBefore(
        siblings.map((s) => s.id),
        input.id,
        input.beforeId,
      );
      for (const [i, sid] of order.entries()) {
        await tx.request.update({
          where: { id: sid },
          data:
            sid === input.id
              ? {
                  position: i,
                  collectionId: input.collectionId,
                  folderId: input.folderId,
                  version: { increment: 1 },
                }
              : { position: i },
        });
      }
    } else {
      const item = await tx.folder.findFirst({
        where: { id: input.id, workspaceId, deletedAt: null },
      });
      if (!item) throw notFound("Folder");
      // Prevent cycles: the new parent must not be the folder itself or one of its descendants.
      if (input.folderId) {
        const chain = await folderChain(input.folderId);
        if (chain.some((f) => f.id === input.id)) {
          throw new AppError(
            "VALIDATION_FAILED",
            "A folder cannot be moved into itself or one of its subfolders",
          );
        }
        if (
          chain.length +
            subtreeDepth(
              input.id,
              await tx.folder.findMany({
                where: { collectionId: item.collectionId, deletedAt: null },
                select: { id: true, parentFolderId: true },
              }),
            ) >
          MAX_FOLDER_DEPTH
        ) {
          throw new AppError(
            "VALIDATION_FAILED",
            `Folders can be nested at most ${MAX_FOLDER_DEPTH} levels deep`,
          );
        }
      }
      const siblings = await tx.folder.findMany({
        where: {
          collectionId: input.collectionId,
          parentFolderId: input.folderId,
          deletedAt: null,
          NOT: { id: input.id },
        },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      const order = insertBefore(
        siblings.map((s) => s.id),
        input.id,
        input.beforeId,
      );
      for (const [i, sid] of order.entries()) {
        await tx.folder.update({
          where: { id: sid },
          data:
            sid === input.id
              ? {
                  position: i,
                  collectionId: input.collectionId,
                  parentFolderId: input.folderId,
                  version: { increment: 1 },
                }
              : { position: i },
        });
      }
      if (item.collectionId !== input.collectionId) {
        // Move the whole subtree (folders and requests) to the new collection.
        const all = await tx.folder.findMany({
          where: { collectionId: item.collectionId },
          select: { id: true, parentFolderId: true },
        });
        const subtree = collectSubtree(input.id, all);
        await tx.folder.updateMany({
          where: { id: { in: subtree } },
          data: { collectionId: input.collectionId },
        });
        await tx.request.updateMany({
          where: { folderId: { in: [input.id, ...subtree] } },
          data: { collectionId: input.collectionId },
        });
      }
    }
    await recordActivity(tx, {
      actorUserId: userId,
      action: `${input.kind}.moved`,
      targetType: input.kind,
      targetId: input.id,
      workspaceId,
      metadata: { collectionId: input.collectionId, folderId: input.folderId },
    });
  });
}

function insertBefore(ids: string[], id: string, beforeId: string | null): string[] {
  const idx = beforeId ? ids.indexOf(beforeId) : -1;
  if (idx < 0) return [...ids, id];
  return [...ids.slice(0, idx), id, ...ids.slice(idx)];
}

function collectSubtree(
  rootId: string,
  all: { id: string; parentFolderId: string | null }[],
): string[] {
  const out: string[] = [];
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const f of all) {
      if (f.parentFolderId === cur) {
        out.push(f.id);
        stack.push(f.id);
      }
    }
  }
  return out;
}

function subtreeDepth(
  rootId: string,
  all: { id: string; parentFolderId: string | null }[],
): number {
  const children = all.filter((f) => f.parentFolderId === rootId);
  return 1 + (children.length ? Math.max(...children.map((c) => subtreeDepth(c.id, all))) : 0);
}
