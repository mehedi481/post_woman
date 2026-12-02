import "server-only";
import { signInternalToken } from "@post-woman/shared/server";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { loadJar } from "@/server/cookies/service";
import { db } from "@/server/db";
import { serverEnv } from "@/server/env";
import { notFound } from "@/server/errors";

/**
 * Starts a WebSocket session: records metadata (never message contents) and mints a
 * 30-second single-use ticket the browser presents to the execution service.
 */
export async function startWebSocketSession(userId: string, workspaceId: string, url: string) {
  await requireWorkspacePermission(userId, workspaceId, "request:execute");
  const env = serverEnv();
  const session = await db().webSocketSessionMetadata.create({
    data: { workspaceId, userId, url: url.slice(0, 4000) },
  });
  const ticket = signInternalToken(
    env.INTERNAL_SERVICE_SECRET,
    { sub: userId, wid: workspaceId, aud: "ws" },
    30,
  );
  const cookies = await loadJar(userId, workspaceId);
  return {
    sessionId: session.id,
    gatewayUrl: `${env.EXECUTION_WS_PUBLIC_URL.replace(/\/$/, "")}/v1/ws?ticket=${encodeURIComponent(ticket)}`,
    cookies,
  };
}

export async function finishWebSocketSession(
  userId: string,
  id: string,
  stats: { closeCode: number | null; messagesSent: number; messagesReceived: number },
) {
  const s = await db().webSocketSessionMetadata.findFirst({ where: { id, userId } });
  if (!s) throw notFound("Session");
  await db().webSocketSessionMetadata.update({
    where: { id },
    data: {
      closedAt: new Date(),
      closeCode: stats.closeCode,
      messagesSent: stats.messagesSent,
      messagesReceived: stats.messagesReceived,
    },
  });
}
