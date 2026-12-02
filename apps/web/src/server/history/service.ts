import "server-only";
import type { HistoryDetail, HistoryEntry, RequestDraft } from "@post-woman/shared";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { aad, decryptJson, encryptJson } from "@/server/crypto";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";

/** Most recent entries kept per user per workspace. */
export const HISTORY_LIMIT = 200;

export async function recordHistory(entry: {
  workspaceId: string;
  userId: string;
  requestId: string | null;
  name: string;
  draft: RequestDraft;
  method: string;
  url: string;
  status: number | null;
  errorCode: string | null;
  durationMs: number;
  responseSize: number;
  tests?: { name: string; passed: boolean; error?: string }[];
}): Promise<string> {
  const created = await db().requestHistory.create({
    data: {
      workspaceId: entry.workspaceId,
      userId: entry.userId,
      requestId: entry.requestId,
      method: entry.method,
      url: entry.url.slice(0, 8000),
      status: entry.status,
      errorCode: entry.errorCode,
      durationMs: entry.durationMs,
      responseSize: entry.responseSize,
      snapshotEnc: encryptJson(
        { name: entry.name, draft: entry.draft },
        aad.history(entry.userId, entry.workspaceId),
      ),
      testResults: entry.tests?.length
        ? {
            create: entry.tests.slice(0, 500).map((t, i) => ({
              name: t.name.slice(0, 500),
              passed: t.passed,
              errorMessage: t.error ?? null,
              position: i,
            })),
          }
        : undefined,
    },
  });
  // Retention: keep the newest HISTORY_LIMIT entries.
  const stale = await db().requestHistory.findMany({
    where: { workspaceId: entry.workspaceId, userId: entry.userId },
    orderBy: { createdAt: "desc" },
    skip: HISTORY_LIMIT,
    select: { id: true },
  });
  if (stale.length)
    await db().requestHistory.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
  return created.id;
}

const select = {
  id: true,
  method: true,
  url: true,
  status: true,
  errorCode: true,
  durationMs: true,
  responseSize: true,
  requestId: true,
  createdAt: true,
} as const;

function toEntry(r: {
  id: string;
  method: string;
  url: string;
  status: number | null;
  errorCode: string | null;
  durationMs: number;
  responseSize: number;
  requestId: string | null;
  createdAt: Date;
}): HistoryEntry {
  return { ...r, createdAt: r.createdAt.toISOString() };
}

/** History is private to each user, even in shared workspaces. */
export async function listHistory(
  userId: string,
  workspaceId: string,
  limit = 100,
): Promise<HistoryEntry[]> {
  await requireWorkspacePermission(userId, workspaceId, "request:execute");
  const rows = await db().requestHistory.findMany({
    where: { workspaceId, userId },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), HISTORY_LIMIT),
    select,
  });
  return rows.map(toEntry);
}

export async function getHistoryDetail(userId: string, id: string): Promise<HistoryDetail> {
  const row = await db().requestHistory.findFirst({ where: { id, userId } });
  if (!row) throw notFound("History entry");
  await requireWorkspacePermission(userId, row.workspaceId, "request:execute");
  const snap = decryptJson<{ name: string; draft: RequestDraft }>(
    row.snapshotEnc,
    aad.history(userId, row.workspaceId),
  );
  return { ...toEntry(row), name: snap.name, draft: snap.draft };
}

export async function clearHistory(userId: string, workspaceId: string) {
  await requireWorkspacePermission(userId, workspaceId, "request:execute");
  await db().requestHistory.deleteMany({ where: { workspaceId, userId } });
}
