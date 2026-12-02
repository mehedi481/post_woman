"use client";

import {
  CheckIcon,
  CloudOffIcon,
  EyeIcon,
  Loader2Icon,
  SaveIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, useInvalidate } from "@/features/collections/lib/api";
import { saveTabNow } from "../lib/use-auto-save";
import { useTabs, useTabsStore } from "../store/tabs-context";
import { isDirty, type RequestTab } from "../store/tabs-store";
import { VersionHistory } from "./version-history";

function SaveState({ tab }: { tab: RequestTab }) {
  const dirty = isDirty(tab);
  if (!tab.savedRequestId) return <span className="text-xs text-muted-foreground">Not saved</span>;
  switch (tab.saveStatus) {
    case "saving":
      return (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Loader2Icon className="size-3 animate-spin" /> Saving…
        </span>
      );
    case "error":
      return (
        <span className="flex items-center gap-1 text-xs text-destructive">
          <CloudOffIcon className="size-3" /> Save failed
        </span>
      );
    case "conflict":
      return (
        <span className="flex items-center gap-1 text-xs text-destructive">
          <TriangleAlertIcon className="size-3" /> Conflict
        </span>
      );
    default:
      return dirty ? (
        <span className="text-xs text-muted-foreground">Unsaved changes</span>
      ) : (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <CheckIcon className="size-3" /> Saved
        </span>
      );
  }
}

/** Request name, save status and conflict/error resolution. */
export function RequestHeader({ tab, onSaveAs }: { tab: RequestTab; onSaveAs: () => void }) {
  const store = useTabsStore();
  const canWrite = useTabs((s) => s.canWrite);
  const renameTab = useTabs((s) => s.renameTab);
  const invalidate = useInvalidate();
  const workspaceId = store.getState().workspaceId;

  async function loadTheirs() {
    if (!tab.savedRequestId) return;
    try {
      const r = await api.request(tab.savedRequestId);
      store
        .getState()
        .replaceDraft(tab.id, r.draft, { baseVersion: r.version, name: r.name, clean: true });
      toast.success("Loaded the latest saved version");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load the latest version");
    }
  }

  async function overwrite() {
    if (!tab.savedRequestId) return;
    try {
      const latest = await api.request(tab.savedRequestId);
      const t = store.getState().tabs.find((x) => x.id === tab.id);
      if (!t) return;
      // Rebase onto the latest version, keeping our draft; then save explicitly.
      store.getState().replaceDraft(tab.id, t.draft, { baseVersion: latest.version, clean: false });
      await saveTabNow(store, tab.id, () => void invalidate.tree(workspaceId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Overwrite failed");
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <input
          aria-label="Request name"
          className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1 text-sm font-medium outline-none hover:bg-accent/50 focus:bg-accent/50 focus:ring-2 focus:ring-ring/40"
          value={tab.name}
          maxLength={200}
          onChange={(e) => renameTab(tab.id, e.target.value || "Untitled request")}
        />
        {!canWrite && tab.savedRequestId && (
          <span
            className="flex items-center gap-1 text-xs text-muted-foreground"
            title="You can send this request but changes are not saved"
          >
            <EyeIcon className="size-3" /> View only
          </span>
        )}
        <SaveState tab={tab} />
        {tab.savedRequestId && <VersionHistory tab={tab} />}
        {tab.saveStatus === "error" && canWrite && (
          <Button
            variant="outline"
            size="xs"
            onClick={() => void saveTabNow(store, tab.id, () => void invalidate.tree(workspaceId))}
          >
            Retry
          </Button>
        )}
        {!tab.savedRequestId && canWrite && (
          <Button variant="outline" size="xs" onClick={onSaveAs}>
            <SaveIcon /> Save
          </Button>
        )}
      </div>
      {tab.saveStatus === "conflict" && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs"
        >
          <TriangleAlertIcon className="size-3.5 text-destructive" />
          <span className="flex-1">
            Someone else saved a newer version of this request. Your edits have not been saved.
          </span>
          <Button variant="outline" size="xs" onClick={loadTheirs}>
            Discard mine, load theirs
          </Button>
          <Button variant="destructive" size="xs" onClick={overwrite}>
            Overwrite with mine
          </Button>
        </div>
      )}
      {tab.saveStatus === "error" && tab.saveError && (
        <p className="text-xs text-destructive">{tab.saveError}. Your edits are kept locally.</p>
      )}
    </div>
  );
}
