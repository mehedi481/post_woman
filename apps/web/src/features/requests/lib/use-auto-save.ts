"use client";

import { useEffect } from "react";
import { api, useInvalidate } from "@/features/collections/lib/api";
import { ApiError } from "@/lib/api-client";
import { useTabsStore } from "../store/tabs-context";
import { isDirty, type RequestTab } from "../store/tabs-store";

const DEBOUNCE_MS = 800;
const RETRY_DELAYS = [2000, 5000, 10000];

/**
 * Debounced auto-save for tabs bound to saved requests. Uses optimistic concurrency: a 409
 * puts the tab into "conflict" and never overwrites a teammate's newer change silently.
 * Network/server errors are retried with backoff, then surfaced as "error".
 */
export function useAutoSave() {
  const store = useTabsStore();
  const invalidate = useInvalidate();

  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const inFlight = new Set<string>();
    const attempts = new Map<string, number>();

    const save = async (tabId: string) => {
      const s = store.getState();
      const tab = s.tabs.find((t) => t.id === tabId);
      if (!tab || !tab.savedRequestId || tab.baseVersion === null || !isDirty(tab) || !s.canWrite)
        return;
      if (tab.saveStatus === "conflict" || inFlight.has(tabId)) return;
      inFlight.add(tabId);
      const revision = tab.revision;
      s.setSaveState(tabId, "saving");
      try {
        const saved = await api.updateRequest(tab.savedRequestId, {
          name: tab.name,
          draft: tab.draft,
          expectedVersion: tab.baseVersion,
        });
        attempts.delete(tabId);
        store
          .getState()
          .markSaved(tabId, { savedRequestId: saved.id, version: saved.version, revision });
        void invalidate.tree(s.workspaceId);
      } catch (err) {
        if (err instanceof ApiError && err.code === "CONFLICT") {
          store.getState().setSaveState(tabId, "conflict", err.message);
        } else if (
          err instanceof ApiError &&
          (err.code === "NOT_FOUND" || err.code === "FORBIDDEN")
        ) {
          store.getState().setSaveState(tabId, "error", err.message);
        } else {
          const n = attempts.get(tabId) ?? 0;
          if (n < RETRY_DELAYS.length) {
            attempts.set(tabId, n + 1);
            store.getState().setSaveState(tabId, "idle");
            timers.set(
              tabId,
              setTimeout(() => void save(tabId), RETRY_DELAYS[n]),
            );
          } else {
            attempts.delete(tabId);
            store
              .getState()
              .setSaveState(tabId, "error", err instanceof Error ? err.message : "Save failed");
          }
        }
      } finally {
        inFlight.delete(tabId);
        // Changes made while saving: schedule another save.
        const latest = store.getState().tabs.find((t) => t.id === tabId);
        if (latest && isDirty(latest) && latest.saveStatus === "saved") schedule(latest);
      }
    };

    const schedule = (tab: RequestTab) => {
      clearTimeout(timers.get(tab.id));
      timers.set(
        tab.id,
        setTimeout(() => void save(tab.id), DEBOUNCE_MS),
      );
    };

    const unsub = store.subscribe((state, prev) => {
      if (!state.hydrated || !state.canWrite) return;
      for (const tab of state.tabs) {
        const before = prev.tabs.find((t) => t.id === tab.id);
        // Schedule on every local edit (retries are scheduled by save() itself).
        if (
          tab.savedRequestId &&
          isDirty(tab) &&
          tab.saveStatus !== "conflict" &&
          before?.revision !== tab.revision
        ) {
          schedule(tab);
        }
      }
    });

    // Save hydrated dirty tabs (recovered local drafts) once.
    for (const tab of store.getState().tabs) if (tab.savedRequestId && isDirty(tab)) schedule(tab);

    const flush = () => {
      for (const id of timers.keys()) void save(id);
    };
    window.addEventListener("beforeunload", flush);
    return () => {
      unsub();
      window.removeEventListener("beforeunload", flush);
      for (const t of timers.values()) clearTimeout(t);
    };
  }, [store, invalidate]);
}

/** Manual save/retry for a single tab (Cmd/Ctrl+S, Retry button). */
export async function saveTabNow(
  store: ReturnType<typeof useTabsStore>,
  tabId: string,
  onTree: () => void,
) {
  const s = store.getState();
  const tab = s.tabs.find((t) => t.id === tabId);
  if (!tab?.savedRequestId || tab.baseVersion === null) return;
  const revision = tab.revision;
  s.setSaveState(tabId, "saving");
  try {
    const saved = await api.updateRequest(tab.savedRequestId, {
      name: tab.name,
      draft: tab.draft,
      expectedVersion: tab.baseVersion,
    });
    store
      .getState()
      .markSaved(tabId, { savedRequestId: saved.id, version: saved.version, revision });
    onTree();
  } catch (err) {
    store
      .getState()
      .setSaveState(
        tabId,
        err instanceof ApiError && err.code === "CONFLICT" ? "conflict" : "error",
        err instanceof Error ? err.message : "Save failed",
      );
  }
}
