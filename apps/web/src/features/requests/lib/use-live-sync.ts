"use client";

import { useEffect } from "react";
import { api, useInvalidate } from "@/features/collections/lib/api";
import { apiFetch } from "@/lib/api-client";
import { useTabsStore } from "../store/tabs-context";
import { isDirty } from "../store/tabs-store";

const INTERVAL_MS = 15_000;

/**
 * Keeps shared workspaces in sync with teammates: refreshes the collection tree and
 * reloads open saved requests whose server version moved on. Tabs with local edits are
 * never overwritten; their next save reports a conflict instead.
 */
export function useLiveSync(enabled: boolean) {
  const store = useTabsStore();
  const invalidate = useInvalidate();
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const tick = async () => {
      if (document.hidden) return;
      const s = store.getState();
      void invalidate.tree(s.workspaceId);
      const saved = s.tabs.filter((t) => t.savedRequestId && t.baseVersion !== null);
      if (!saved.length) return;
      try {
        const { versions } = await apiFetch<{ versions: Record<string, number | null> }>(
          `/api/workspaces/${s.workspaceId}/request-versions`,
          {
            method: "POST",
            body: JSON.stringify({ ids: [...new Set(saved.map((t) => t.savedRequestId!))] }),
          },
        );
        for (const tab of saved) {
          const server = versions[tab.savedRequestId!];
          if (server === null) {
            store.getState().detachSaved(tab.savedRequestId!); // deleted by someone else
          } else if (
            server !== undefined &&
            server > tab.baseVersion! &&
            !isDirty(tab) &&
            tab.saveStatus !== "saving"
          ) {
            const fresh = await api.request(tab.savedRequestId!);
            if (stopped) return;
            const latest = store.getState().tabs.find((t) => t.id === tab.id);
            if (latest && !isDirty(latest))
              store.getState().replaceDraft(tab.id, fresh.draft, {
                baseVersion: fresh.version,
                name: fresh.name,
                clean: true,
              });
          }
        }
      } catch {
        /* transient: try again next tick */
      }
    };
    const timer = setInterval(() => void tick(), INTERVAL_MS);
    const onFocus = () => void tick();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled, store, invalidate]);
}
