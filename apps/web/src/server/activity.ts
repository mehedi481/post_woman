import "server-only";
import type { Prisma } from "@post-woman/database";

export interface ActivityEntry {
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  workspaceId?: string | null;
  organizationId?: string | null;
  metadata?: Prisma.InputJsonObject;
  ipAddress?: string | null;
}

type Tx = Pick<Prisma.TransactionClient, "activityLog">;

/** Records an audit entry. Pass the transaction client so the log commits atomically. */
export async function recordActivity(tx: Tx, entry: ActivityEntry): Promise<void> {
  await tx.activityLog.create({
    data: {
      actorUserId: entry.actorUserId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      workspaceId: entry.workspaceId ?? null,
      organizationId: entry.organizationId ?? null,
      metadata: entry.metadata ?? {},
      ipAddress: entry.ipAddress ?? null,
    },
  });
}
