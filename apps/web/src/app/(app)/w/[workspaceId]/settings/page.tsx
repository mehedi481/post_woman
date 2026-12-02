import type { Metadata } from "next";
import { workspaceRoleCan } from "@post-woman/shared";
import { PageHeader } from "@/components/page-header";
import { DataSettings } from "@/features/workspaces/components/data-settings";
import { DeleteWorkspace } from "@/features/workspaces/components/delete-workspace";
import { ProxySettings } from "@/features/workspaces/components/proxy-settings";
import { WorkspaceMembers } from "@/features/workspaces/components/workspace-members";
import { WorkspaceSettingsForm } from "@/features/workspaces/components/workspace-settings-form";
import { loadWorkspacePage } from "@/server/workspaces/page-access";

export const metadata: Metadata = { title: "Workspace settings" };

export default async function WorkspaceSettingsPage({
  params,
}: PageProps<"/w/[workspaceId]/settings">) {
  const { workspaceId } = await params;
  const { workspace } = await loadWorkspacePage(workspaceId);
  const canEdit = workspaceRoleCan(workspace.role, "workspace:update");
  const canDelete = workspaceRoleCan(workspace.role, "workspace:delete") && !workspace.isDefault;

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PageHeader title="Workspace settings" />
      <div className="grid gap-10 p-6">
        <section className="grid gap-3">
          <h2 className="text-sm font-medium">General</h2>
          <WorkspaceSettingsForm workspace={workspace} canEdit={canEdit} />
        </section>
        {workspace.type === "ORGANIZATION" && (
          <section className="grid gap-3">
            <h2 className="text-sm font-medium">Members</h2>
            <WorkspaceMembers
              workspaceId={workspace.id}
              canManage={workspaceRoleCan(workspace.role, "workspace:manage_members")}
            />
          </section>
        )}
        <section className="grid gap-3">
          <h2 className="text-sm font-medium">Proxy</h2>
          <ProxySettings workspaceId={workspace.id} canEdit={canEdit} />
        </section>
        <section className="grid gap-3">
          <h2 className="text-sm font-medium">Data</h2>
          <DataSettings
            workspaceId={workspace.id}
            workspaceName={workspace.name}
            canWrite={workspaceRoleCan(workspace.role, "resource:write")}
            canReplace={canEdit}
            canReadSecrets={workspaceRoleCan(workspace.role, "secret:read")}
          />
        </section>
        <section className="grid max-w-lg gap-3 rounded-md border border-destructive/40 p-4">
          <h2 className="text-sm font-medium">Delete workspace</h2>
          {workspace.isDefault ? (
            <p className="text-sm text-muted-foreground">
              This is your default personal workspace and cannot be deleted.
            </p>
          ) : canDelete ? (
            <>
              <p className="text-sm text-muted-foreground">
                Removes the workspace and all of its contents for every member.
              </p>
              <div>
                <DeleteWorkspace id={workspace.id} name={workspace.name} />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Only the{" "}
              {workspace.type === "ORGANIZATION" ? "organization owner" : "workspace owner"} can
              delete it.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
