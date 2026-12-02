"use client";

import { Columns2Icon, Rows2Icon, SendIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { RequestAuth } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { SaveRequestDialog } from "@/features/collections/components/save-request-dialog";
import { useInvalidate } from "@/features/collections/lib/api";
import { saveTabNow, useAutoSave } from "../lib/use-auto-save";
import { useLiveSync } from "../lib/use-live-sync";
import { useExecute } from "../lib/use-execute";
import { ScriptEditor } from "@/features/testing/components/script-editor";
import { TestResultsView, testSummary } from "@/features/testing/components/test-results";
import { CookieManager } from "@/features/cookies/components/cookie-manager";
import { useTabsStore } from "../store/tabs-context";
import { useTabs } from "../store/tabs-context";
import { RequestPane } from "./request-pane";
import { ResponsePane } from "./response-pane";
import { TabsBar } from "./tabs-bar";

export function ApiClient() {
  const tabs = useTabs((s) => s.tabs);
  const activeTabId = useTabs((s) => s.activeTabId);
  const layout = useTabs((s) => s.layout);
  const { setUrl, setParams, updateDraft, openNewTab, closeTab, setLayout } = useTabs((s) => s);
  const { send, cancel } = useExecute();
  const store = useTabsStore();
  const invalidate = useInvalidate();
  const canWrite = useTabs((s) => s.canWrite);
  const hydrated = useTabs((s) => s.hydrated);
  const [saveDialogTab, setSaveDialogTab] = useState<string | null>(null);
  const [cookiesOpen, setCookiesOpen] = useState(false);
  const tab = tabs.find((t) => t.id === activeTabId) ?? null;
  useAutoSave();
  useLiveSync(true);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "Enter" && activeTabId) {
        e.preventDefault();
        e.stopPropagation();
        void send(activeTabId);
      } else if (mod && e.key.toLowerCase() === "s" && activeTabId) {
        e.preventDefault();
        e.stopPropagation();
        const t = store.getState().tabs.find((x) => x.id === activeTabId);
        if (!t || !canWrite) return;
        if (t.savedRequestId)
          void saveTabNow(store, t.id, () => void invalidate.tree(store.getState().workspaceId));
        else setSaveDialogTab(t.id);
      } else if (e.altKey && !mod && e.code === "KeyT") {
        e.preventDefault();
        openNewTab();
      } else if (e.altKey && !mod && e.code === "KeyW" && activeTabId) {
        e.preventDefault();
        closeTab(activeTabId);
      }
    };
    // Capture phase: Monaco handles Ctrl/⌘+Enter itself and would swallow the event.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [activeTabId, send, openNewTab, closeTab, store, canWrite, invalidate]);

  // Inherited credentials stay on the server; the preview only shows non-inherited auth.
  const effectiveAuth: RequestAuth = tab
    ? tab.draft.auth.type === "inherit"
      ? { type: "none" }
      : tab.draft.auth
    : { type: "none" };
  const inheritHint = tab?.inheritedAuth
    ? `Inherits ${tab.inheritedAuth.type === "apikey" ? "API key" : tab.inheritedAuth.type} authorization from ${tab.inheritedAuth.sourceKind} “${tab.inheritedAuth.sourceName}”. It is applied on the server when the request is sent.`
    : tab?.savedRequestId
      ? "No parent folder or collection defines authorization, so none is sent."
      : undefined;

  if (!hydrated) return null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TabsBar
        onClose={closeTab}
        actions={
          tab && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="my-1"
              aria-label={
                layout === "stacked"
                  ? "Show response beside request"
                  : "Show response below request"
              }
              title={layout === "stacked" ? "Response beside request" : "Response below request"}
              onClick={() => setLayout(layout === "stacked" ? "side-by-side" : "stacked")}
            >
              {layout === "stacked" ? <Columns2Icon /> : <Rows2Icon />}
            </Button>
          )
        }
      />
      {!tab ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
          <SendIcon className="size-6" />
          <p>No request open.</p>
          <Button size="sm" onClick={() => openNewTab()}>
            New request
          </Button>
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <ResizablePanelGroup
            key={layout}
            orientation={layout === "stacked" ? "vertical" : "horizontal"}
          >
            <ResizablePanel defaultSize="50" minSize="20">
              <RequestPane
                tab={tab}
                effectiveAuth={effectiveAuth}
                inheritHint={inheritHint}
                onSaveAs={() => setSaveDialogTab(tab.id)}
                onUrl={(url) => setUrl(tab.id, url)}
                onParams={(params) => setParams(tab.id, params)}
                onPatch={(patch) => updateDraft(tab.id, patch)}
                onSend={() => void send(tab.id)}
                onCancel={() => cancel(tab.id)}
                extraTabs={[
                  {
                    value: "pre",
                    label: "Pre-request",
                    count: tab.draft.scripts.preRequest.trim() ? 1 : 0,
                    content: (
                      <ScriptEditor
                        kind="pre"
                        value={tab.draft.scripts.preRequest}
                        onChange={(v) =>
                          updateDraft(tab.id, { scripts: { ...tab.draft.scripts, preRequest: v } })
                        }
                      />
                    ),
                  },
                  {
                    value: "tests",
                    label: "Tests",
                    count: tab.draft.scripts.test.trim() ? 1 : 0,
                    content: (
                      <ScriptEditor
                        kind="test"
                        value={tab.draft.scripts.test}
                        onChange={(v) =>
                          updateDraft(tab.id, { scripts: { ...tab.draft.scripts, test: v } })
                        }
                      />
                    ),
                  },
                ]}
              />
            </ResizablePanel>
            <ResizableHandle />
            <ResizablePanel defaultSize="50" minSize="15">
              <section aria-label="Response" className="h-full min-h-0">
                <ResponsePane
                  response={tab.response}
                  onCancel={() => cancel(tab.id)}
                  onManageCookies={() => setCookiesOpen(true)}
                  extraTabs={
                    tab.response.status === "done" && tab.response.tests
                      ? [
                          {
                            value: "tests",
                            label: "Tests",
                            badge: (() => {
                              const s = testSummary(tab.response.tests);
                              if (!s) return null;
                              return (
                                <span
                                  className={
                                    s.failed || s.errors
                                      ? "ml-1 text-[10px] text-destructive"
                                      : "ml-1 text-[10px] text-success"
                                  }
                                >
                                  {s.passed}/{s.total}
                                </span>
                              );
                            })(),
                            content: <TestResultsView run={tab.response.tests} />,
                          },
                        ]
                      : undefined
                  }
                />
              </section>
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>
      )}
      <CookieManager
        open={cookiesOpen}
        onOpenChange={setCookiesOpen}
        workspaceId={store.getState().workspaceId}
      />
      {saveDialogTab && (
        <SaveRequestDialog
          key={saveDialogTab}
          tabId={saveDialogTab}
          open
          onOpenChange={(o) => !o && setSaveDialogTab(null)}
        />
      )}
    </div>
  );
}
