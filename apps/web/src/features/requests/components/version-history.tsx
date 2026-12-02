"use client";

import { useQuery } from "@tanstack/react-query";
import { HistoryIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { RequestDraft } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useInvalidate } from "@/features/collections/lib/api";
import { apiFetch } from "@/lib/api-client";
import { formatRelative } from "@/lib/format";
import { useTabs, useTabsStore } from "../store/tabs-context";
import type { RequestTab } from "../store/tabs-store";

/** Change history of a saved request: browse versions and restore one as a new version. */
export function VersionHistory({ tab }: { tab: RequestTab }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const store = useTabsStore();
  const canWrite = useTabs((s) => s.canWrite);
  const invalidate = useInvalidate();
  const id = tab.savedRequestId!;
  const versions = useQuery({
    queryKey: ["versions", id],
    queryFn: () =>
      apiFetch<{ versions: { version: number; author: string | null; createdAt: string }[] }>(
        `/api/requests/${id}/versions`,
      ).then((r) => r.versions),
    enabled: open,
  });
  const detail = useQuery({
    queryKey: ["version", id, selected],
    queryFn: () =>
      apiFetch<{ version: { version: number; name: string; draft: RequestDraft } }>(
        `/api/requests/${id}/versions/${selected}`,
      ).then((r) => r.version),
    enabled: open && selected !== null,
  });

  async function restore(version: number) {
    try {
      const t = store.getState().tabs.find((x) => x.id === tab.id);
      if (!t || t.baseVersion === null) return;
      const r = await apiFetch<{ request: { version: number; name: string; draft: RequestDraft } }>(
        `/api/requests/${id}/versions/${version}/restore`,
        {
          method: "POST",
          body: JSON.stringify({ expectedVersion: t.baseVersion }),
        },
      );
      store.getState().replaceDraft(tab.id, r.request.draft, {
        baseVersion: r.request.version,
        name: r.request.name,
        clean: true,
      });
      await invalidate.tree(store.getState().workspaceId);
      toast.success(`Restored version ${version}`);
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Restore failed");
    }
  }

  return (
    <>
      <Button variant="ghost" size="xs" onClick={() => setOpen(true)} aria-label="Change history">
        <HistoryIcon /> History
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Change history</DialogTitle>
            <DialogDescription>
              Snapshots are taken when someone saves (at most every 5 minutes per author). Restoring
              creates a new version.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-[200px_1fr] gap-4">
            <ul className="grid content-start gap-px text-sm" aria-label="Versions">
              {versions.data?.map((v) => (
                <li key={v.version}>
                  <button
                    type="button"
                    onClick={() => setSelected(v.version)}
                    className={`w-full rounded-md px-2 py-1.5 text-left hover:bg-accent ${selected === v.version ? "bg-accent" : ""}`}
                  >
                    <span className="block font-medium">Version {v.version}</span>
                    <span className="block text-xs text-muted-foreground">
                      {v.author ?? "Unknown"} · {formatRelative(v.createdAt)}
                    </span>
                  </button>
                </li>
              ))}
              {versions.data?.length === 0 && (
                <li className="text-xs text-muted-foreground">No versions yet.</li>
              )}
            </ul>
            <div className="min-w-0">
              {detail.data ? (
                <div className="grid gap-2 text-xs">
                  <p>
                    <span className="font-medium">{detail.data.name}</span> ·{" "}
                    <span className="font-mono">
                      {detail.data.draft.method} {detail.data.draft.url}
                    </span>
                  </p>
                  <pre className="max-h-96 overflow-auto rounded-md border bg-muted/30 p-2 font-mono text-[11px]">
                    {JSON.stringify(detail.data.draft, null, 2)}
                  </pre>
                  {canWrite && (
                    <div>
                      <Button size="sm" onClick={() => void restore(detail.data!.version)}>
                        Restore this version
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Select a version to see its contents.
                </p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
