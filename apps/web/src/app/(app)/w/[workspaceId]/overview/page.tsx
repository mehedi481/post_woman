import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { describeActivity, formatRelative } from "@/lib/format";
import { listWorkspaceActivity } from "@/server/workspaces/activity";
import { loadWorkspacePage } from "@/server/workspaces/page-access";
import { listWorkspacesForUser } from "@/server/workspaces/service";
import Link from "next/link";

export const metadata: Metadata = { title: "Overview" };

const ROLE_LABEL = { OWNER: "Owner", ADMIN: "Admin", EDITOR: "Editor", VIEWER: "Viewer" } as const;

export default async function WorkspaceOverviewPage({
  params,
}: PageProps<"/w/[workspaceId]/overview">) {
  const { workspaceId } = await params;
  const { user, workspace } = await loadWorkspacePage(workspaceId);
  const [activity, workspaces] = await Promise.all([
    listWorkspaceActivity(user.id, workspace.id, 15),
    listWorkspacesForUser(user.id),
  ]);

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        title={workspace.name}
        description={workspace.description ?? undefined}
        meta={
          <>
            <Badge variant="secondary">
              {workspace.type === "PERSONAL" ? "Personal" : workspace.organization?.name}
            </Badge>
            <Badge variant="outline">{ROLE_LABEL[workspace.role]}</Badge>
            {workspace.isDefault && <Badge variant="outline">Default</Badge>}
          </>
        }
      />
      <div className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby="activity-heading" className="min-w-0">
          <h2 id="activity-heading" className="mb-2 text-sm font-medium">
            Recent activity
          </h2>
          {activity.length === 0 ? (
            <p className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
              No activity yet.
            </p>
          ) : (
            <ol className="divide-y rounded-md border">
              {activity.map((a) => (
                <li
                  key={a.id}
                  className="flex items-baseline justify-between gap-4 px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{a.actorName ?? "System"}</span>{" "}
                    <span className="text-muted-foreground">{describeActivity(a.action)}</span>
                  </span>
                  <time
                    dateTime={a.createdAt}
                    className="shrink-0 text-xs text-muted-foreground tabular-nums"
                  >
                    {formatRelative(a.createdAt)}
                  </time>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="workspaces-heading">
          <h2 id="workspaces-heading" className="mb-2 text-sm font-medium">
            Your workspaces
          </h2>
          <ul className="divide-y rounded-md border">
            {workspaces.map((ws) => (
              <li key={ws.id}>
                <Link
                  href={`/w/${ws.id}`}
                  aria-current={ws.id === workspace.id ? "page" : undefined}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-accent aria-[current=page]:bg-accent"
                >
                  <span className="truncate">{ws.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {ws.type === "PERSONAL" ? "Personal" : ws.organization?.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
