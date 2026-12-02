"use client";

import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import type { HttpMethod } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, useHistory, useInvalidate } from "@/features/collections/lib/api";
import { MethodBadge } from "@/features/requests/components/method-badge";
import { statusTone } from "@/features/requests/lib/response";
import { useTabsStore } from "@/features/requests/store/tabs-context";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

const TONE = {
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
};

export function HistoryList({ workspaceId, active }: { workspaceId: string; active: boolean }) {
  const { data, isLoading } = useHistory(workspaceId, active);
  const store = useTabsStore();
  const invalidate = useInvalidate();

  async function open(id: string) {
    try {
      const entry = await api.historyEntry(id);
      store.getState().openNewTab({ name: entry.name, draft: entry.draft });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open history entry");
    }
  }

  if (isLoading)
    return (
      <div className="grid gap-1 p-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-8" />
        ))}
      </div>
    );
  if (!data?.length)
    return (
      <p className="px-3 py-4 text-xs text-muted-foreground">
        Requests you send appear here. History is private to you.
      </p>
    );
  return (
    <div className="grid gap-1">
      <div className="flex justify-end px-2">
        <Button
          variant="ghost"
          size="xs"
          onClick={async () => {
            await api.clearHistory(workspaceId);
            await invalidate.history(workspaceId);
          }}
        >
          <Trash2Icon /> Clear
        </Button>
      </div>
      <ul aria-label="Request history" className="grid gap-px px-1.5">
        {data.map((h) => (
          <li key={h.id}>
            <button
              type="button"
              onClick={() => void open(h.id)}
              className="grid w-full gap-0.5 rounded-md px-2 py-1 text-left hover:bg-sidebar-accent"
              title={h.url}
            >
              <span className="flex min-w-0 items-center gap-1 text-xs">
                <MethodBadge method={h.method as HttpMethod} />
                <span className="truncate font-mono text-[11px]">
                  {h.url.replace(/^https?:\/\//, "")}
                </span>
              </span>
              <span className="flex items-center gap-2 pl-10 text-[10px] text-muted-foreground">
                <span
                  className={cn(
                    "font-mono",
                    h.status ? TONE[statusTone(h.status)] : "text-destructive",
                  )}
                >
                  {h.status ?? h.errorCode}
                </span>
                <span>{h.durationMs} ms</span>
                <span className="ml-auto">{formatRelative(h.createdAt)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
