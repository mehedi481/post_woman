import type { Metadata } from "next";
import { WebSocketClient } from "@/features/websocket/components/websocket-client";
import { loadWorkspacePage } from "@/server/workspaces/page-access";

export const metadata: Metadata = { title: "WebSocket" };

export default async function WebSocketPage({ params }: PageProps<"/w/[workspaceId]/websocket">) {
  const { workspaceId } = await params;
  const { workspace } = await loadWorkspacePage(workspaceId);
  return <WebSocketClient workspaceId={workspace.id} />;
}
