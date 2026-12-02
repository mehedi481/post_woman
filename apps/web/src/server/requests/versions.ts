import "server-only";
import { redactAuth, type RequestDraft } from "@post-woman/shared";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { loadRequest } from "@/server/collections/access";
import { canReadSecrets } from "@/server/collections/secure-fields";
import { aad, decryptJson } from "@/server/crypto";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { updateSavedRequest } from "./service";

export interface RequestVersionSummary {
  version: number;
  author: string | null;
  createdAt: string;
}

export async function listRequestVersions(
  userId: string,
  requestId: string,
): Promise<RequestVersionSummary[]> {
  await loadRequest(userId, requestId, "resource:read");
  const rows = await db().requestVersion.findMany({
    where: { requestId },
    orderBy: { version: "desc" },
    take: 100,
    include: { author: { select: { name: true } } },
  });
  return rows.map((r) => ({
    version: r.version,
    author: r.author?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getRequestVersion(userId: string, requestId: string, version: number) {
  const { request, access } = await loadRequest(userId, requestId, "resource:read");
  const row = await db().requestVersion.findUnique({
    where: { requestId_version: { requestId, version } },
  });
  if (!row) throw notFound("Version");
  const snap = decryptJson<{ name: string; draft: RequestDraft }>(
    row.snapshotEnc,
    aad.snapshot(request.workspaceId),
  );
  const draft = canReadSecrets(access.role)
    ? snap.draft
    : { ...snap.draft, auth: redactAuth(snap.draft.auth) };
  return { version: row.version, name: snap.name, draft, createdAt: row.createdAt.toISOString() };
}

/** Restores an old version by saving it as a new version (history is never rewritten). */
export async function restoreRequestVersion(
  userId: string,
  requestId: string,
  version: number,
  expectedVersion: number,
) {
  const { request } = await loadRequest(userId, requestId, "resource:write");
  const row = await db().requestVersion.findUnique({
    where: { requestId_version: { requestId, version } },
  });
  if (!row) throw notFound("Version");
  const snap = decryptJson<{ name: string; draft: RequestDraft }>(
    row.snapshotEnc,
    aad.snapshot(request.workspaceId),
  );
  return updateSavedRequest(userId, requestId, {
    name: snap.name,
    draft: snap.draft,
    expectedVersion,
  });
}

/** Current versions of several requests (for keeping open tabs in sync with teammates). */
export async function currentVersions(
  userId: string,
  workspaceId: string,
  ids: string[],
): Promise<Record<string, number | null>> {
  await requireWorkspacePermission(userId, workspaceId, "resource:read");
  const rows = await db().request.findMany({
    where: { id: { in: ids.slice(0, 100) }, workspaceId, deletedAt: null },
    select: { id: true, version: true },
  });
  const found = new Map(rows.map((r) => [r.id, r.version]));
  return Object.fromEntries(ids.slice(0, 100).map((id) => [id, found.get(id) ?? null]));
}
