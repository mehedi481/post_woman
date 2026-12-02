"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { stripTransientData } from "@post-woman/shared";
import { idbGet, idbSet } from "@/lib/idb";
import { createTabsStore, type PersistedTabs, type TabsState, type TabsStore } from "./tabs-store";

const TabsContext = createContext<TabsStore | null>(null);

/**
 * One tab store per user+workspace, persisted to IndexedDB so open tabs and unsaved drafts
 * survive reloads and connectivity problems. File contents are never persisted.
 */
export function TabsProvider({
  workspaceId,
  userId,
  canWrite,
  children,
}: {
  workspaceId: string;
  userId: string;
  canWrite: boolean;
  children: ReactNode;
}) {
  const [store] = useState(() => createTabsStore(workspaceId, canWrite));
  const key = `tabs:${userId}:${workspaceId}`;

  useEffect(() => {
    let cancelled = false;
    void idbGet<PersistedTabs>(key).then((data) => {
      if (!cancelled) store.getState().hydrate(data);
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = store.subscribe((s) => {
      if (!s.hydrated) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const data: PersistedTabs = {
          tabs: s.tabs.map((t) => {
            const { response, ...rest } = t;
            void response; // responses are not persisted
            return { ...rest, draft: stripTransientData(t.draft) };
          }),
          activeTabId: s.activeTabId,
          activeEnvironmentId: s.activeEnvironmentId,
          layout: s.layout,
        };
        void idbSet(key, data);
      }, 400);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsub();
    };
  }, [store, key]);

  return <TabsContext value={store}>{children}</TabsContext>;
}

export function useTabsStore(): TabsStore {
  const store = useContext(TabsContext);
  if (!store) throw new Error("useTabsStore must be used inside <TabsProvider>");
  return store;
}

export function useTabs<T>(selector: (s: TabsState) => T): T {
  return useStore(useTabsStore(), selector);
}
