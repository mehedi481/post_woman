"use client";

import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import type { WorkspaceMemberView } from "@post-woman/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

const LABEL = { OWNER: "Owner", ADMIN: "Admin", EDITOR: "Editor", VIEWER: "Viewer" } as const;
const RANK = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 } as const;

/** Workspace access for organization members. Org owners/admins have implicit access. */
export function WorkspaceMembers({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  const { data, refetch } = useQuery({
    queryKey: ["ws-members", workspaceId],
    queryFn: () =>
      apiFetch<{ members: WorkspaceMemberView[] }>(`/api/workspaces/${workspaceId}/members`).then(
        (r) => r.members,
      ),
  });
  async function set(userId: string, role: string) {
    try {
      if (role === "")
        await apiFetch(`/api/workspaces/${workspaceId}/members/${encodeURIComponent(userId)}`, {
          method: "DELETE",
        });
      else
        await apiFetch(`/api/workspaces/${workspaceId}/members`, {
          method: "PUT",
          body: JSON.stringify({ userId, role }),
        });
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }
  if (!data) return <p className="text-xs text-muted-foreground">Loading…</p>;
  return (
    <div className="grid max-w-3xl gap-2">
      <p className="text-xs text-muted-foreground">
        This workspace is invitation-only. Organization owners and admins always have access; other
        organization members need to be added here.
      </p>
      <ul className="divide-y rounded-md border text-sm" aria-label="Workspace members">
        {data.map((m) => (
          <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
            <div className="grid min-w-0 flex-1">
              <span className="truncate font-medium">{m.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {m.email} · org {LABEL[m.orgRole].toLowerCase()}
              </span>
            </div>
            {m.implicit ? (
              <Badge variant="secondary">{LABEL[m.effectiveRole!]} (via organization)</Badge>
            ) : canManage ? (
              <select
                aria-label={`Workspace access for ${m.name}`}
                className="h-7 rounded-md border bg-background px-2 text-xs"
                value={m.workspaceRole ?? ""}
                onChange={(e) => void set(m.userId, e.target.value)}
              >
                <option value="">No access</option>
                {(["EDITOR", "VIEWER"] as const)
                  .filter((r) => RANK[r] <= RANK[m.orgRole])
                  .map((r) => (
                    <option key={r} value={r}>
                      {LABEL[r]}
                    </option>
                  ))}
              </select>
            ) : (
              <Badge variant="outline">
                {m.effectiveRole ? LABEL[m.effectiveRole] : "No access"}
              </Badge>
            )}
          </li>
        ))}
      </ul>
      {canManage && (
        <Button variant="link" size="sm" className="justify-self-start px-0" asChild>
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              void refetch();
            }}
          >
            Refresh
          </a>
        </Button>
      )}
    </div>
  );
}
