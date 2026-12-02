import type { Metadata } from "next";
import { ApiClient } from "@/features/requests/components/api-client";
import { loadWorkspacePage } from "@/server/workspaces/page-access";

export const metadata: Metadata = { title: "Requests" };

export default async function WorkspaceClientPage({ params }: PageProps<"/w/[workspaceId]">) {
  const { workspaceId } = await params;
  await loadWorkspacePage(workspaceId);
  return <ApiClient />;
}
