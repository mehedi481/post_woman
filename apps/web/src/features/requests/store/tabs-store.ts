"use client";

import { createStore } from "zustand/vanilla";
import {
  buildUrlFromParams,
  emptyRequestDraft,
  syncParamsFromUrl,
  type ExecutionResult,
  type RequestDraft,
} from "@post-woman/shared";
import { newId } from "@/lib/id";

export type ResponseState =
  | { status: "idle" }
  | { status: "loading"; startedAt: number }
  | {
      status: "done";
      result: ExecutionResult;
      receivedAt: number;
      warnings: string[];
      tests?: TestRunView;
    };

/** Results of pre-request/test scripts (Stage 4). */
export interface TestRunView {
  tests: { name: string; passed: boolean; error?: string }[];
  logs: { level: string; message: string }[];
  errors: string[];
}

export type SaveStatus = "idle" | "saving" | "saved" | "error" | "conflict";

export interface RequestTab {
  id: string;
  name: string;
  draft: RequestDraft;
  /** Server id when the tab is bound to a saved request. */
  savedRequestId: string | null;
  /** Server version the draft is based on, for conflict detection. */
  baseVersion: number | null;
  collectionId: string | null;
  /** Incremented on every local edit; auto-save compares it to know what was saved. */
  revision: number;
  savedRevision: number;
  saveStatus: SaveStatus;
  saveError: string | null;
  /** Credentials were hidden by the server (no secret access); show read-only hint. */
  authRedacted: boolean;
  inheritedAuth: { type: string; sourceKind: "folder" | "collection"; sourceName: string } | null;
  response: ResponseState;
}

export function isDirty(t: RequestTab) {
  return t.revision !== t.savedRevision;
}

export interface PersistedTabs {
  tabs: Omit<RequestTab, "response">[];
  activeTabId: string | null;
  activeEnvironmentId: string | null;
  layout: "stacked" | "side-by-side";
}

export interface TabsState {
  workspaceId: string;
  canWrite: boolean;
  hydrated: boolean;
  tabs: RequestTab[];
  activeTabId: string | null;
  activeEnvironmentId: string | null;
  layout: "stacked" | "side-by-side";

  openNewTab: (
    init?: Partial<
      Pick<
        RequestTab,
        | "name"
        | "draft"
        | "savedRequestId"
        | "baseVersion"
        | "collectionId"
        | "authRedacted"
        | "inheritedAuth"
      >
    >,
  ) => string;
  /** Focuses an existing tab bound to a saved request, or returns null. */
  focusSaved: (savedRequestId: string) => string | null;
  closeTab: (id: string) => void;
  activate: (id: string) => void;
  renameTab: (id: string, name: string) => void;
  updateDraft: (id: string, patch: Partial<RequestDraft>) => void;
  replaceDraft: (
    id: string,
    draft: RequestDraft,
    opts: { baseVersion: number; name?: string; clean: boolean },
  ) => void;
  setUrl: (id: string, url: string) => void;
  setParams: (id: string, params: RequestDraft["params"]) => void;
  setResponse: (id: string, response: ResponseState) => void;
  setSaveState: (id: string, status: SaveStatus, error?: string | null) => void;
  markSaved: (
    id: string,
    saved: {
      savedRequestId: string;
      version: number;
      revision: number;
      name?: string;
      collectionId?: string;
    },
  ) => void;
  detachSaved: (savedRequestId: string) => void;
  setActiveEnvironment: (id: string | null) => void;
  setLayout: (layout: TabsState["layout"]) => void;
  hydrate: (data: PersistedTabs | undefined) => void;
}

function mapTab(tabs: RequestTab[], id: string, fn: (t: RequestTab) => RequestTab): RequestTab[] {
  return tabs.map((t) => (t.id === id ? fn(t) : t));
}

const edited = (t: RequestTab, draft: RequestDraft): RequestTab => ({
  ...t,
  draft,
  revision: t.revision + 1,
  saveStatus: t.saveStatus === "conflict" ? "conflict" : "idle",
});

export function createTabsStore(workspaceId: string, canWrite: boolean) {
  return createStore<TabsState>()((set, get) => ({
    workspaceId,
    canWrite,
    hydrated: false,
    tabs: [],
    activeTabId: null,
    activeEnvironmentId: null,
    layout: "stacked",

    openNewTab: (init) => {
      const id = newId();
      const tab: RequestTab = {
        id,
        name: init?.name ?? "Untitled request",
        draft: init?.draft ?? emptyRequestDraft(),
        savedRequestId: init?.savedRequestId ?? null,
        baseVersion: init?.baseVersion ?? null,
        collectionId: init?.collectionId ?? null,
        revision: 0,
        savedRevision: init?.savedRequestId ? 0 : init?.draft ? -1 : 0,
        saveStatus: "idle",
        saveError: null,
        authRedacted: init?.authRedacted ?? false,
        inheritedAuth: init?.inheritedAuth ?? null,
        response: { status: "idle" },
      };
      set((s) => ({ tabs: [...s.tabs, tab], activeTabId: id }));
      return id;
    },

    focusSaved: (savedRequestId) => {
      const t = get().tabs.find((x) => x.savedRequestId === savedRequestId);
      if (!t) return null;
      set({ activeTabId: t.id });
      return t.id;
    },

    closeTab: (id) =>
      set((s) => {
        const idx = s.tabs.findIndex((t) => t.id === id);
        const tabs = s.tabs.filter((t) => t.id !== id);
        let activeTabId = s.activeTabId;
        if (s.activeTabId === id) activeTabId = tabs[Math.min(idx, tabs.length - 1)]?.id ?? null;
        return { tabs, activeTabId };
      }),

    activate: (id) => set({ activeTabId: id }),

    renameTab: (id, name) =>
      set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...edited(t, t.draft), name })) })),

    updateDraft: (id, patch) =>
      set((s) => ({ tabs: mapTab(s.tabs, id, (t) => edited(t, { ...t.draft, ...patch })) })),

    replaceDraft: (id, draft, opts) =>
      set((s) => ({
        tabs: mapTab(s.tabs, id, (t) => ({
          ...t,
          draft,
          name: opts.name ?? t.name,
          baseVersion: opts.baseVersion,
          revision: t.revision + 1,
          savedRevision: opts.clean ? t.revision + 1 : t.savedRevision,
          saveStatus: "idle",
          saveError: null,
        })),
      })),

    setUrl: (id, url) =>
      set((s) => ({
        tabs: mapTab(s.tabs, id, (t) =>
          edited(t, { ...t.draft, url, params: syncParamsFromUrl(url, t.draft.params, newId) }),
        ),
      })),

    setParams: (id, params) =>
      set((s) => ({
        tabs: mapTab(s.tabs, id, (t) =>
          edited(t, { ...t.draft, params, url: buildUrlFromParams(t.draft.url, params) }),
        ),
      })),

    setResponse: (id, response) =>
      set((s) => ({ tabs: mapTab(s.tabs, id, (t) => ({ ...t, response })) })),

    setSaveState: (id, status, error = null) =>
      set((s) => ({
        tabs: mapTab(s.tabs, id, (t) => ({ ...t, saveStatus: status, saveError: error })),
      })),

    markSaved: (id, saved) =>
      set((s) => ({
        tabs: mapTab(s.tabs, id, (t) => ({
          ...t,
          savedRequestId: saved.savedRequestId,
          baseVersion: saved.version,
          savedRevision: saved.revision,
          collectionId: saved.collectionId ?? t.collectionId,
          name: saved.name ?? t.name,
          saveStatus: t.revision === saved.revision ? "saved" : "idle",
          saveError: null,
        })),
      })),

    detachSaved: (savedRequestId) =>
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.savedRequestId === savedRequestId
            ? {
                ...t,
                savedRequestId: null,
                baseVersion: null,
                savedRevision: -1,
                saveStatus: "idle",
              }
            : t,
        ),
      })),

    setActiveEnvironment: (activeEnvironmentId) => set({ activeEnvironmentId }),
    setLayout: (layout) => set({ layout }),

    hydrate: (data) =>
      set(() => {
        if (!data) return { hydrated: true };
        return {
          hydrated: true,
          tabs: data.tabs.map((t) => ({
            ...t,
            saveStatus: t.saveStatus === "saving" ? "idle" : t.saveStatus,
            response: { status: "idle" } as ResponseState,
          })),
          activeTabId: data.activeTabId,
          activeEnvironmentId: data.activeEnvironmentId,
          layout: data.layout,
        };
      }),
  }));
}

export type TabsStore = ReturnType<typeof createTabsStore>;
