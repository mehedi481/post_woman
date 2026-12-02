import Link from "next/link";
import type { WorkspaceSummary } from "@post-woman/shared";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { WorkspaceSwitcher } from "@/features/workspaces/components/workspace-switcher";
import type { CurrentUser } from "@/server/session";
import { UserMenu } from "./user-menu";

export function TopBar({
  user,
  workspaces,
  organizations,
}: {
  user: CurrentUser;
  workspaces: WorkspaceSummary[];
  organizations: { id: string; name: string }[];
}) {
  return (
    <header className="flex h-11 shrink-0 items-center gap-3 border-b bg-sidebar px-3">
      <Link
        href="/"
        aria-label="POST_WOMAN home"
        className="rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Logo />
      </Link>
      <span className="h-5 w-px bg-border" aria-hidden="true" />
      <WorkspaceSwitcher workspaces={workspaces} organizations={organizations} />
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <UserMenu name={user.name} email={user.email} />
      </div>
    </header>
  );
}
