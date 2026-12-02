"use client";

import { PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useTabs } from "../store/tabs-context";
import { isDirty } from "../store/tabs-store";
import { MethodBadge } from "./method-badge";

export function TabsBar({
  onClose,
  actions,
}: {
  onClose: (id: string) => void;
  actions?: React.ReactNode;
}) {
  const tabs = useTabs((s) => s.tabs);
  const activeTabId = useTabs((s) => s.activeTabId);
  const activate = useTabs((s) => s.activate);
  const openNewTab = useTabs((s) => s.openNewTab);

  return (
    <div className="flex h-9 shrink-0 items-stretch border-b bg-sidebar">
      <div
        role="tablist"
        aria-label="Open requests"
        className="flex min-w-0 flex-1 overflow-x-auto"
      >
        {tabs.map((t) => {
          const active = t.id === activeTabId;
          const dirty = isDirty(t);
          return (
            <div
              key={t.id}
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => activate(t.id)}
              onAuxClick={(e) => e.button === 1 && onClose(t.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") activate(t.id);
              }}
              className={cn(
                "group relative flex max-w-56 min-w-32 cursor-pointer items-center gap-1 border-r px-2 text-xs select-none",
                active
                  ? "bg-background text-foreground"
                  : "text-muted-foreground hover:bg-accent/50",
              )}
            >
              {active && (
                <span className="absolute inset-x-0 top-0 h-0.5 bg-primary" aria-hidden="true" />
              )}
              <MethodBadge method={t.draft.method} />
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              {t.saveStatus === "conflict" || t.saveStatus === "error" ? (
                <span
                  className="size-1.5 shrink-0 rounded-full bg-destructive group-hover:hidden"
                  aria-label={t.saveStatus === "conflict" ? "Save conflict" : "Save failed"}
                />
              ) : dirty ? (
                <span
                  className="size-1.5 shrink-0 rounded-full bg-primary group-hover:hidden"
                  aria-label="Unsaved changes"
                />
              ) : null}
              <button
                type="button"
                aria-label={`Close ${t.name}`}
                className={cn(
                  "shrink-0 rounded-sm p-0.5 hover:bg-accent",
                  dirty || t.saveStatus === "conflict" || t.saveStatus === "error"
                    ? "hidden group-hover:block"
                    : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                )}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(t.id);
                }}
              >
                <XIcon className="size-3" />
              </button>
            </div>
          );
        })}
      </div>
      {actions}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="m-1"
            aria-label="New request tab"
            onClick={() => openNewTab()}
          >
            <PlusIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>New request (Alt+T)</TooltipContent>
      </Tooltip>
    </div>
  );
}
