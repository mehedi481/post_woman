import { TopBar } from "@/components/app-shell/top-bar";
import { requireUserOrRedirect } from "@/server/session";
import { listOrganizations } from "@/server/organizations/service";
import { ensureDefaultWorkspace, listWorkspacesForUser } from "@/server/workspaces/service";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUserOrRedirect();
  await ensureDefaultWorkspace(user);
  const [workspaces, organizations] = await Promise.all([
    listWorkspacesForUser(user.id),
    listOrganizations(user.id),
  ]);
  return (
    <div className="flex h-svh flex-col overflow-hidden">
      <TopBar
        user={user}
        workspaces={workspaces}
        organizations={organizations.map((o) => ({ id: o.id, name: o.name }))}
      />
      <div className="flex min-h-0 flex-1">{children}</div>
    </div>
  );
}
