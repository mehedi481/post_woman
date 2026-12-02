import "server-only";
import type { Prisma } from "@post-woman/database";
import {
  MAX_IMPORT_DEPTH,
  MAX_IMPORT_ITEMS,
  NATIVE_COLLECTION_FORMAT,
  NATIVE_COLLECTION_VERSION,
  containerScriptsSchema,
  measureItems,
  redactAuth,
  REDACTED,
  stripTransientData,
  type CollectionExport,
  type NativeCollection,
  type NativeItem,
  type RequestAuth,
} from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { loadCollection } from "@/server/collections/access";
import {
  canReadSecrets,
  decryptContainerAuth,
  encryptContainerAuth,
  encryptRequestAuth,
  variableInitialValue,
} from "@/server/collections/secure-fields";
import { aad, encrypt } from "@/server/crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { createId } from "@/server/ids";
import { rowToDraft } from "@/server/requests/service";

/** Credentials blanked (not "••••") so an export never looks like it contains a secret. */
function stripCredentials(auth: RequestAuth): RequestAuth {
  const r = redactAuth(auth);
  const blank = (s: string) => (s === REDACTED ? "" : s);
  switch (r.type) {
    case "bearer":
      return { ...r, token: blank(r.token) };
    case "basic":
      return { ...r, password: blank(r.password) };
    case "apikey":
      return { ...r, value: blank(r.value) };
    case "custom":
      return { ...r, headers: r.headers.map((h) => ({ ...h, value: blank(h.value) })) };
    default:
      return r;
  }
}

/** Builds the native representation of one collection. */
export async function buildNativeCollection(
  collectionId: string,
  workspaceId: string,
  includeSecrets: boolean,
): Promise<NativeCollection> {
  const [collection, folders, requests, vars] = await Promise.all([
    db().collection.findUniqueOrThrow({ where: { id: collectionId } }),
    db().folder.findMany({
      where: { collectionId, deletedAt: null },
      orderBy: { position: "asc" },
    }),
    db().request.findMany({
      where: { collectionId, deletedAt: null },
      orderBy: { position: "asc" },
    }),
    db().collectionVariable.findMany({ where: { collectionId }, orderBy: { position: "asc" } }),
  ]);
  const fixAuth = (a: RequestAuth) => (includeSecrets ? a : stripCredentials(a));

  const itemsFor = (folderId: string | null): NativeItem[] => [
    ...folders
      .filter((f) => f.parentFolderId === folderId)
      .map((f): NativeItem => {
        const auth = decryptContainerAuth(f.authConfigEnc, workspaceId);
        return {
          type: "folder",
          name: f.name,
          ...(auth.type !== "inherit" ? { auth: fixAuth(auth) } : {}),
          scripts: containerScriptsSchema.parse(f.scripts),
          items: itemsFor(f.id),
        };
      }),
    ...requests
      .filter((r) => r.folderId === folderId)
      .map((r): NativeItem => {
        const draft = stripTransientData(rowToDraft(r));
        return { type: "request", name: r.name, request: { ...draft, auth: fixAuth(draft.auth) } };
      }),
  ];

  const colAuth = decryptContainerAuth(collection.authConfigEnc, workspaceId);
  return {
    name: collection.name,
    ...(collection.description ? { description: collection.description } : {}),
    ...(colAuth.type !== "inherit" ? { auth: fixAuth(colAuth) } : {}),
    scripts: containerScriptsSchema.parse(collection.scripts),
    variables: vars.map((v) => ({
      key: v.key,
      value: v.isSecret && !includeSecrets ? "" : variableInitialValue(v, workspaceId),
      isSecret: v.isSecret,
      enabled: v.enabled,
      ...(v.description ? { description: v.description } : {}),
    })),
    items: itemsFor(null),
  };
}

export async function exportCollection(
  userId: string,
  collectionId: string,
  includeSecrets: boolean,
): Promise<CollectionExport> {
  const { collection, access } = await loadCollection(userId, collectionId, "resource:read");
  if (includeSecrets && !canReadSecrets(access.role)) {
    throw new AppError("FORBIDDEN", "You are not allowed to export secret values");
  }
  const native = await buildNativeCollection(collectionId, collection.workspaceId, includeSecrets);
  await db().activityLog.create({
    data: {
      actorUserId: userId,
      action: "collection.exported",
      targetType: "collection",
      targetId: collectionId,
      workspaceId: collection.workspaceId,
      metadata: { includeSecrets },
    },
  });
  return {
    format: NATIVE_COLLECTION_FORMAT,
    version: NATIVE_COLLECTION_VERSION,
    exportedAt: new Date().toISOString(),
    secretsIncluded: includeSecrets,
    collection: native,
  };
}

/** Writes a native collection into a workspace (already validated). Runs inside `tx`. */
export async function writeNativeCollection(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  userId: string,
  native: NativeCollection,
  position: number,
): Promise<string> {
  const { count, depth } = measureItems(native.items);
  if (count > MAX_IMPORT_ITEMS)
    throw new AppError(
      "VALIDATION_FAILED",
      `Too many items (${count}); the limit is ${MAX_IMPORT_ITEMS}`,
    );
  if (depth > MAX_IMPORT_DEPTH)
    throw new AppError(
      "VALIDATION_FAILED",
      `Folders are nested too deeply (${depth}); the limit is ${MAX_IMPORT_DEPTH}`,
    );
  const seen = new Set<string>();
  for (const v of native.variables) {
    if (seen.has(v.key))
      throw new AppError("VALIDATION_FAILED", `Duplicate collection variable "${v.key}"`);
    seen.add(v.key);
  }

  const collectionId = createId();
  await tx.collection.create({
    data: {
      id: collectionId,
      workspaceId,
      name: native.name,
      description: native.description ?? null,
      authConfigEnc:
        native.auth && native.auth.type !== "inherit"
          ? encryptContainerAuth(native.auth, workspaceId)
          : null,
      scripts: native.scripts ?? { preRequest: "", test: "" },
      position,
      createdById: userId,
    },
  });
  for (const [i, v] of native.variables.entries()) {
    await tx.collectionVariable.create({
      data: {
        id: createId(),
        collectionId,
        key: v.key,
        initialValue: v.isSecret ? null : v.value,
        initialValueEnc: v.isSecret ? encrypt(v.value, aad.variable(workspaceId)) : null,
        isSecret: v.isSecret,
        enabled: v.enabled,
        description: v.description ?? null,
        position: i,
      },
    });
  }

  const writeItems = async (items: NativeItem[], parentFolderId: string | null) => {
    let folderPos = 0;
    let requestPos = 0;
    for (const item of items) {
      if (item.type === "folder") {
        const id = createId();
        await tx.folder.create({
          data: {
            id,
            workspaceId,
            collectionId,
            parentFolderId,
            name: item.name,
            authConfigEnc:
              item.auth && item.auth.type !== "inherit"
                ? encryptContainerAuth(item.auth, workspaceId)
                : null,
            scripts: item.scripts ?? { preRequest: "", test: "" },
            position: folderPos++,
          },
        });
        await writeItems(item.items, id);
      } else {
        const d = stripTransientData(item.request);
        await tx.request.create({
          data: {
            id: createId(),
            workspaceId,
            collectionId,
            folderId: parentFolderId,
            name: item.name,
            method: d.method,
            url: d.url,
            params: d.params,
            headers: d.headers,
            body: d.body,
            settings: d.settings,
            scripts: d.scripts,
            authConfigEnc: encryptRequestAuth(d.auth, workspaceId),
            position: requestPos++,
            createdById: userId,
            updatedById: userId,
          },
        });
      }
    }
  };
  await writeItems(native.items, null);
  return collectionId;
}

/** Imports collections atomically: either all are created or none. */
export async function importNativeCollections(
  userId: string,
  workspaceId: string,
  collections: NativeCollection[],
  source: string,
) {
  await requireWorkspacePermission(userId, workspaceId, "resource:write");
  return db().$transaction(
    async (tx) => {
      const last = await tx.collection.aggregate({
        where: { workspaceId, deletedAt: null },
        _max: { position: true },
      });
      let pos = (last._max.position ?? -1) + 1;
      const ids: string[] = [];
      for (const c of collections)
        ids.push(await writeNativeCollection(tx, workspaceId, userId, c, pos++));
      await recordActivity(tx, {
        actorUserId: userId,
        action: "collection.imported",
        targetType: "workspace",
        targetId: workspaceId,
        workspaceId,
        metadata: { source, count: ids.length },
      });
      return ids;
    },
    { timeout: 60_000 },
  );
}
