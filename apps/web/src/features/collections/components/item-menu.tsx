"use client";

import { MoreHorizontalIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type MenuEntry =
  | {
      label: string;
      icon?: ComponentType<{ className?: string }>;
      onSelect: () => void;
      destructive?: boolean;
    }
  | "separator";

/** Wraps a row with a right-click context menu and renders a matching "…" button. */
export function ItemMenu({
  entries,
  label,
  children,
}: {
  entries: MenuEntry[];
  label: string;
  children: (menuButton: ReactNode) => ReactNode;
}) {
  if (entries.length === 0) return <>{children(null)}</>;
  const button = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Actions for ${label}`}
          className="opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48" onClick={(e) => e.stopPropagation()}>
        {entries.map((e, i) =>
          e === "separator" ? (
            <DropdownMenuSeparator key={i} />
          ) : (
            <DropdownMenuItem
              key={e.label}
              variant={e.destructive ? "destructive" : "default"}
              onSelect={e.onSelect}
            >
              {e.icon && <e.icon />} {e.label}
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>{children(button)}</div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        {entries.map((e, i) =>
          e === "separator" ? (
            <ContextMenuSeparator key={i} />
          ) : (
            <ContextMenuItem
              key={e.label}
              variant={e.destructive ? "destructive" : "default"}
              onSelect={e.onSelect}
            >
              {e.icon && <e.icon />} {e.label}
            </ContextMenuItem>
          ),
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
