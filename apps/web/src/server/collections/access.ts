import "server-only";
import type { WorkspaceAction } from "@post-woman/shared";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";

/**
 * Resource loaders. Each looks the resource up by id (ignoring soft-deleted rows and rows
 * whose parents are deleted), then authorizes against the workspace stored in the database.
 */

export async function loadCollection(userId: string, id: string, action: WorkspaceAction) {
  const c = await db().collection.findFirst({
    where: { id, deletedAt: null, workspace: { deletedAt: null } },
  });
  if (!c) throw notFound("Collection");
  const access = await requireWorkspacePermission(userId, c.workspaceId, action);
  return { collection: c, access };
}

export async function loadFolder(userId: string, id: string, action: WorkspaceAction) {
  const f = await db().folder.findFirst({
    where: { id, deletedAt: null, collection: { deletedAt: null } },
  });
  if (!f) throw notFound("Folder");
  const access = await requireWorkspacePermission(userId, f.workspaceId, action);
  if (await hasDeletedAncestor(f.parentFolderId)) throw notFound("Folder");
  return { folder: f, access };
}

export async function loadRequest(userId: string, id: string, action: WorkspaceAction) {
  const r = await db().request.findFirst({
    where: { id, deletedAt: null, collection: { deletedAt: null } },
    include: { updatedBy: { select: { name: true } } },
  });
  if (!r) throw notFound("Request");
  const access = await requireWorkspacePermission(userId, r.workspaceId, action);
  if (await hasDeletedAncestor(r.folderId)) throw notFound("Request");
  return { request: r, access };
}

export async function loadEnvironment(userId: string, id: string, action: WorkspaceAction) {
  const e = await db().environment.findFirst({ where: { id, deletedAt: null } });
  if (!e) throw notFound("Environment");
  const access = await requireWorkspacePermission(userId, e.workspaceId, action);
  return { environment: e, access };
}

/** Folder ancestry chain from a folder up to the collection root (nearest first). */
export async function folderChain(folderId: string | null) {
  const chain: {
    id: string;
    parentFolderId: string | null;
    authConfigEnc: string | null;
    deletedAt: Date | null;
    scripts: unknown;
    name: string;
  }[] = [];
  let cur = folderId;
  for (let depth = 0; cur && depth < 32; depth++) {
    const f = await db().folder.findUnique({
      where: { id: cur },
      select: {
        id: true,
        parentFolderId: true,
        authConfigEnc: true,
        deletedAt: true,
        scripts: true,
        name: true,
      },
    });
    if (!f) break;
    chain.push(f);
    cur = f.parentFolderId;
  }
  return chain;
}

async function hasDeletedAncestor(folderId: string | null): Promise<boolean> {
  return (await folderChain(folderId)).some((f) => f.deletedAt !== null);
}
