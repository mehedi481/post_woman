import "server-only";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { db } from "@/server/db";

export interface ActivityItem {
  id: string;
  action: string;
  targetType: string;
  actorName: string | null;
  createdAt: string;
}

export async function listWorkspaceActivity(
  userId: string,
  workspaceId: string,
  limit = 20,
): Promise<ActivityItem[]> {
  await requireWorkspacePermission(userId, workspaceId, "workspace:view_activity");
  const rows = await db().activityLog.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 100),
    select: {
      id: true,
      action: true,
      targetType: true,
      createdAt: true,
      actor: { select: { name: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    targetType: r.targetType,
    actorName: r.actor?.name ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}
