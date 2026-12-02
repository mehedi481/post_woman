"use client";

import { Building2Icon, CheckIcon, ChevronsUpDownIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import type { WorkspaceSummary } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CreateWorkspaceDialog } from "./create-workspace-dialog";
import { CreateOrganizationDialog } from "@/features/organizations/components/create-organization-dialog";

function groupWorkspaces(
  workspaces: WorkspaceSummary[],
  organizations: { id: string; name: string }[],
) {
  const groups = new Map<
    string,
    { label: string; orgId: string | null; items: WorkspaceSummary[] }
  >();
  groups.set("personal", { label: "Personal", orgId: null, items: [] });
  for (const o of organizations)
    groups.set(`org:${o.id}`, { label: o.name, orgId: o.id, items: [] });
  for (const ws of workspaces) {
    const key = ws.organization ? `org:${ws.organization.id}` : "personal";
    if (!groups.has(key))
      groups.set(key, { label: ws.organization!.name, orgId: ws.organization!.id, items: [] });
    groups.get(key)!.items.push(ws);
  }
  return [...groups.values()];
}

export function WorkspaceSwitcher({
  workspaces,
  organizations,
}: {
  workspaces: WorkspaceSummary[];
  organizations: { id: string; name: string }[];
}) {
  const router = useRouter();
  const params = useParams<{ workspaceId?: string }>();
  const [createOpen, setCreateOpen] = useState(false);
  const [orgOpen, setOrgOpen] = useState(false);
  const current = workspaces.find((w) => w.id === params.workspaceId);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="max-w-64 gap-2 px-2 font-medium"
            aria-label="Switch workspace"
          >
            <span className="truncate">{current?.name ?? "Select workspace"}</span>
            {current && (
              <span className="rounded-sm bg-muted px-1 py-px text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                {current.type === "PERSONAL" ? "Personal" : current.organization?.name}
              </span>
            )}
            <ChevronsUpDownIcon className="size-3.5 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {groupWorkspaces(workspaces, organizations).map((group) => (
            <DropdownMenuGroup key={group.orgId ?? "personal"}>
              <DropdownMenuLabel className="flex items-center justify-between text-xs text-muted-foreground">
                {group.label}
                {group.orgId && (
                  <button
                    type="button"
                    className="rounded p-0.5 hover:bg-accent"
                    aria-label={`Manage ${group.label}`}
                    onClick={() => router.push(`/orgs/${group.orgId}`)}
                  >
                    <SettingsIcon className="size-3.5" />
                  </button>
                )}
              </DropdownMenuLabel>
              {group.items.length === 0 && (
                <p className="px-2 py-1 text-xs text-muted-foreground">
                  No workspaces you can access
                </p>
              )}
              {group.items.map((ws) => (
                <DropdownMenuItem key={ws.id} onSelect={() => router.push(`/w/${ws.id}`)}>
                  <span className="truncate">{ws.name}</span>
                  {ws.id === current?.id && <CheckIcon className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setCreateOpen(true)}>
            <PlusIcon /> New personal workspace
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOrgOpen(true)}>
            <Building2Icon /> New organization
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateWorkspaceDialog open={createOpen} onOpenChange={setCreateOpen} />
      <CreateOrganizationDialog open={orgOpen} onOpenChange={setOrgOpen} />
    </>
  );
}
