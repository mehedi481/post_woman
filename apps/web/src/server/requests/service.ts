import "server-only";
import {
  requestBodySchema,
  requestDraftSchema,
  requestScriptsSchema,
  requestSettingsSchema,
  keyValueSchema,
  stripTransientData,
  unredactAuth,
  type RequestDraft,
  type SavedRequest,
  type UpdateRequestInput,
} from "@post-woman/shared";
import { z } from "zod";
import { recordActivity } from "@/server/activity";
import { loadCollection, loadRequest } from "@/server/collections/access";
import {
  canReadSecrets,
  decryptRequestAuth,
  encryptRequestAuth,
  presentAuth,
} from "@/server/collections/secure-fields";
import { conflict } from "@/server/collections/service";
import { aad, encryptJson } from "@/server/crypto";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { resolveInheritedAuth } from "@/server/execution/context";
import { createId } from "@/server/ids";

/** Snapshots are taken at most this often per request (auto-save produces many writes). */
const VERSION_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;

type RequestRow = NonNullable<Awaited<ReturnType<ReturnType<typeof db>["request"]["findFirst"]>>>;

export function rowToDraft(row: RequestRow): RequestDraft {
  return requestDraftSchema.parse({
    method: row.method,
    url: row.url,
    params: z.array(keyValueSchema).parse(row.params),
    headers: z.array(keyValueSchema).parse(row.headers),
    body: requestBodySchema.parse(row.body),
    settings: requestSettingsSchema.parse(row.settings),
    scripts: requestScriptsSchema.parse(row.scripts),
    auth: decryptRequestAuth(row.authConfigEnc, row.workspaceId),
  });
}

function draftColumns(draft: RequestDraft, workspaceId: string) {
  const d = stripTransientData(draft);
  return {
    method: d.method,
    url: d.url,
    params: d.params,
    headers: d.headers,
    body: d.body,
    settings: d.settings,
    scripts: d.scripts,
    authConfigEnc: encryptRequestAuth(d.auth, workspaceId),
  };
}

export async function getSavedRequest(userId: string, id: string): Promise<SavedRequest> {
  const { request, access } = await loadRequest(userId, id, "resource:read");
  const draft = rowToDraft(request);
  const { auth, authRedacted } = presentAuth(draft.auth, access.role);
  const inherited = await resolveInheritedAuth(
    request.workspaceId,
    request.collectionId,
    request.folderId,
  );
  return {
    inheritedAuth: inherited.source
      ? {
          type: inherited.auth.type,
          sourceKind: inherited.source.kind,
          sourceName: inherited.source.name,
        }
      : null,
    id: request.id,
    name: request.name,
    collectionId: request.collectionId,
    folderId: request.folderId,
    version: request.version,
    draft: { ...draft, auth },
    authRedacted,
    updatedAt: request.updatedAt.toISOString(),
    updatedBy: request.updatedBy?.name ?? null,
  };
}

export async function createSavedRequest(
  userId: string,
  collectionId: string,
  input: { name: string; folderId?: string | null; draft: RequestDraft },
) {
  const { collection } = await loadCollection(userId, collectionId, "resource:write");
  const folderId = input.folderId ?? null;
  if (folderId) {
    const f = await db().folder.findFirst({
      where: { id: folderId, collectionId, deletedAt: null },
    });
    if (!f) throw notFound("Folder");
  }
  const id = createId();
  await db().$transaction(async (tx) => {
    const last = await tx.request.aggregate({
      where: { collectionId, folderId, deletedAt: null },
      _max: { position: true },
    });
    await tx.request.create({
      data: {
        id,
        workspaceId: collection.workspaceId,
        collectionId,
        folderId,
        name: input.name,
        ...draftColumns(input.draft, collection.workspaceId),
        position: (last._max.position ?? -1) + 1,
        createdById: userId,
        updatedById: userId,
      },
    });
    await tx.requestVersion.create({
      data: {
        requestId: id,
        version: 1,
        authorId: userId,
        snapshotEnc: encryptJson(
          { name: input.name, draft: stripTransientData(input.draft) },
          aad.snapshot(collection.workspaceId),
        ),
      },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "request.created",
      targetType: "request",
      targetId: id,
      workspaceId: collection.workspaceId,
      metadata: { name: input.name },
    });
  });
  return getSavedRequest(userId, id);
}

export async function updateSavedRequest(
  userId: string,
  id: string,
  input: UpdateRequestInput,
): Promise<SavedRequest> {
  const { request, access } = await loadRequest(userId, id, "resource:write");
  let draft = input.draft;
  if (draft && !canReadSecrets(access.role)) {
    draft = {
      ...draft,
      auth: unredactAuth(
        draft.auth,
        decryptRequestAuth(request.authConfigEnc, request.workspaceId),
      ),
    };
  }
  const newVersion = input.expectedVersion + 1;
  await db().$transaction(async (tx) => {
    const res = await tx.request.updateMany({
      where: { id, deletedAt: null, version: input.expectedVersion },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(draft ? draftColumns(draft, request.workspaceId) : {}),
        version: { increment: 1 },
        updatedById: userId,
      },
    });
    if (res.count === 0) throw conflict("request");

    const lastSnapshot = await tx.requestVersion.findFirst({
      where: { requestId: id },
      orderBy: { version: "desc" },
      select: { createdAt: true, authorId: true },
    });
    const due =
      !lastSnapshot ||
      lastSnapshot.authorId !== userId ||
      Date.now() - lastSnapshot.createdAt.getTime() > VERSION_SNAPSHOT_INTERVAL_MS;
    if (due) {
      const current = await tx.request.findUniqueOrThrow({ where: { id } });
      await tx.requestVersion.create({
        data: {
          requestId: id,
          version: newVersion,
          authorId: userId,
          snapshotEnc: encryptJson(
            { name: current.name, draft: rowToDraft(current) },
            aad.snapshot(request.workspaceId),
          ),
        },
      });
      await recordActivity(tx, {
        actorUserId: userId,
        action: "request.updated",
        targetType: "request",
        targetId: id,
        workspaceId: request.workspaceId,
        metadata: { version: newVersion },
      });
    }
  });
  return getSavedRequest(userId, id);
}

export async function deleteSavedRequest(userId: string, id: string) {
  const { request } = await loadRequest(userId, id, "resource:write");
  await db().$transaction(async (tx) => {
    await tx.request.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "request.deleted",
      targetType: "request",
      targetId: id,
      workspaceId: request.workspaceId,
      metadata: { name: request.name },
    });
  });
}

export async function duplicateSavedRequest(userId: string, id: string) {
  const { request } = await loadRequest(userId, id, "resource:write");
  await loadCollection(userId, request.collectionId, "resource:write");
  const draft = rowToDraft(request);
  return createSavedRequest(userId, request.collectionId, {
    name: `${request.name} (copy)`.slice(0, 200),
    folderId: request.folderId,
    draft,
  });
}
