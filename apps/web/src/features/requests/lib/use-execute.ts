"use client";

import { useCallback } from "react";
import type { ExecutionResult } from "@post-woman/shared";
import { useInvalidate } from "@/features/collections/lib/api";
import { apiFetch } from "@/lib/api-client";
import { useTabsStore } from "../store/tabs-context";

const controllers = new Map<string, AbortController>();

interface ExecuteResponse {
  result: ExecutionResult;
  warnings: string[];
  scripts: {
    tests: { name: string; passed: boolean; error?: string }[];
    logs: { level: string; message: string }[];
    errors: string[];
  } | null;
}

/** Sends the active draft of a tab through the server-side executor; supports cancel. */
export function useExecute() {
  const store = useTabsStore();
  const invalidate = useInvalidate();

  const send = useCallback(
    async (tabId: string) => {
      const tab = store.getState().tabs.find((t) => t.id === tabId);
      if (!tab) return;
      controllers.get(tabId)?.abort();
      const controller = new AbortController();
      controllers.set(tabId, controller);
      store.getState().setResponse(tabId, { status: "loading", startedAt: Date.now() });
      try {
        const res = await apiFetch<ExecuteResponse>(
          `/api/workspaces/${encodeURIComponent(store.getState().workspaceId)}/execute`,
          {
            method: "POST",
            body: JSON.stringify({
              draft: tab.draft,
              requestId: tab.savedRequestId,
              environmentId: store.getState().activeEnvironmentId,
              name: tab.name,
            }),
            signal: controller.signal,
          },
        );
        store.getState().setResponse(tabId, {
          status: "done",
          result: res.result,
          receivedAt: Date.now(),
          warnings: res.warnings,
          ...(res.scripts ? { tests: res.scripts } : {}),
        });
        void invalidate.history(store.getState().workspaceId);
      } catch (err) {
        const cancelled = controller.signal.aborted;
        store.getState().setResponse(tabId, {
          status: "done",
          receivedAt: Date.now(),
          warnings: [],
          result: {
            ok: false,
            error: cancelled
              ? { code: "CANCELLED", message: "Request was cancelled" }
              : {
                  code: "INTERNAL",
                  message: err instanceof Error ? err.message : "Request failed",
                },
            timings: { ttfbMs: null, totalMs: 0 },
            redirects: [],
          },
        });
      } finally {
        if (controllers.get(tabId) === controller) controllers.delete(tabId);
      }
    },
    [store, invalidate],
  );

  const cancel = useCallback((tabId: string) => {
    controllers.get(tabId)?.abort();
  }, []);

  return { send, cancel };
}
