import { TabsProvider } from "@/features/requests/store/tabs-context";
import { WorkspaceSidebar } from "@/features/workspaces/components/workspace-sidebar";
import { workspaceRoleCan } from "@post-woman/shared";
import { loadWorkspacePage } from "@/server/workspaces/page-access";

export default async function WorkspaceLayout({
  children,
  params,
}: LayoutProps<"/w/[workspaceId]">) {
  const { workspaceId } = await params;
  const { user, workspace } = await loadWorkspacePage(workspaceId);
  return (
    <TabsProvider
      key={workspace.id}
      workspaceId={workspace.id}
      userId={user.id}
      canWrite={workspaceRoleCan(workspace.role, "resource:write")}
    >
      <WorkspaceSidebar workspace={workspace} />
      <main className="min-h-0 min-w-0 flex-1 overflow-hidden">{children}</main>
    </TabsProvider>
  );
}
