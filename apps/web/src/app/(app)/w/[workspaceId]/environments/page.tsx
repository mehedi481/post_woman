import type { Metadata } from "next";
import { workspaceRoleCan } from "@post-woman/shared";
import { EnvironmentsManager } from "@/features/environments/components/environments-manager";
import { loadWorkspacePage } from "@/server/workspaces/page-access";

export const metadata: Metadata = { title: "Environments" };

export default async function EnvironmentsPage({
  params,
}: PageProps<"/w/[workspaceId]/environments">) {
  const { workspaceId } = await params;
  const { workspace } = await loadWorkspacePage(workspaceId);
  return (
    <EnvironmentsManager
      workspaceId={workspace.id}
      canWrite={workspaceRoleCan(workspace.role, "resource:write")}
    />
  );
}
