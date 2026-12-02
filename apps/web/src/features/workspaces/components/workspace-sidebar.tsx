"use client";

import {
  LayoutDashboardIcon,
  RadioTowerIcon,
  SendIcon,
  SettingsIcon,
  VariableIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import { workspaceRoleCan, type WorkspaceSummary } from "@post-woman/shared";
import { SidebarPanel } from "@/features/collections/components/sidebar-panel";
import { cn } from "@/lib/utils";

function NavLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-7 items-center gap-2 rounded-md px-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
      )}
    >
      <Icon className="size-4 text-muted-foreground" />
      {label}
    </Link>
  );
}

/** Left sidebar of a workspace: navigation, environment selector, collections and history. */
export function WorkspaceSidebar({ workspace }: { workspace: WorkspaceSummary }) {
  const pathname = usePathname();
  const base = `/w/${workspace.id}`;
  return (
    <aside aria-label="Workspace" className="flex w-64 shrink-0 flex-col border-r bg-sidebar">
      <nav aria-label="Workspace sections" className="grid gap-0.5 border-b p-2">
        <NavLink href={base} label="Requests" icon={SendIcon} active={pathname === base} />
        <NavLink
          href={`${base}/websocket`}
          label="WebSocket"
          icon={RadioTowerIcon}
          active={pathname === `${base}/websocket`}
        />
        <NavLink
          href={`${base}/environments`}
          label="Environments"
          icon={VariableIcon}
          active={pathname.startsWith(`${base}/environments`)}
        />
        <NavLink
          href={`${base}/overview`}
          label="Overview"
          icon={LayoutDashboardIcon}
          active={pathname === `${base}/overview`}
        />
        <NavLink
          href={`${base}/settings`}
          label="Settings"
          icon={SettingsIcon}
          active={pathname.startsWith(`${base}/settings`)}
        />
      </nav>
      <div className="min-h-0 flex-1">
        <SidebarPanel
          workspaceId={workspace.id}
          canWrite={workspaceRoleCan(workspace.role, "resource:write")}
        />
      </div>
    </aside>
  );
}
