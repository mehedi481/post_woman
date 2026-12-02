"use client";

import type { RequestAuth, RequestDraft } from "@post-woman/shared";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RequestTab } from "../store/tabs-store";
import { AuthEditor } from "./auth-editor";
import { BodyEditor } from "./body-editor";
import { HeadersEditor } from "./headers-editor";
import { KeyValueEditor } from "./key-value-editor";
import { SettingsEditor } from "./settings-editor";
import { RequestHeader } from "./request-header";
import { UrlBar } from "./url-bar";

function Count({ n }: { n: number }) {
  return n > 0 ? <span className="ml-1 text-[10px] text-primary tabular-nums">{n}</span> : null;
}

export interface RequestPaneProps {
  tab: RequestTab;
  effectiveAuth: RequestAuth;
  inheritHint?: string;
  onUrl: (url: string) => void;
  onParams: (params: RequestDraft["params"]) => void;
  onPatch: (patch: Partial<RequestDraft>) => void;
  onSend: () => void;
  onCancel: () => void;
  onSaveAs: () => void;
  /** Extra tabs (scripts/tests) injected by later stages. */
  extraTabs?: { value: string; label: string; content: React.ReactNode; count?: number }[];
}

export function RequestPane({
  tab,
  effectiveAuth,
  inheritHint,
  onUrl,
  onParams,
  onPatch,
  onSend,
  onCancel,
  onSaveAs,
  extraTabs = [],
}: RequestPaneProps) {
  const d = tab.draft;
  const enabledCount = (rows: { enabled: boolean; key: string }[]) =>
    rows.filter((r) => r.enabled && r.key).length;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <RequestHeader tab={tab} onSaveAs={onSaveAs} />
      <UrlBar
        method={d.method}
        url={d.url}
        loading={tab.response.status === "loading"}
        onMethod={(method) => onPatch({ method })}
        onUrl={onUrl}
        onSend={onSend}
        onCancel={onCancel}
        collectionId={tab.collectionId}
      />
      <Tabs defaultValue="params" className="flex min-h-0 flex-1 flex-col">
        <TabsList variant="line" className="h-8 shrink-0">
          <TabsTrigger value="params">
            Params
            <Count n={enabledCount(d.params)} />
          </TabsTrigger>
          <TabsTrigger value="auth">
            Authorization
            {d.auth.type !== "inherit" && d.auth.type !== "none" && (
              <span className="ml-1 size-1.5 rounded-full bg-primary" />
            )}
          </TabsTrigger>
          <TabsTrigger value="headers">
            Headers
            <Count n={enabledCount(d.headers)} />
          </TabsTrigger>
          <TabsTrigger value="body">
            Body
            {d.body.mode !== "none" && <span className="ml-1 size-1.5 rounded-full bg-primary" />}
          </TabsTrigger>
          {extraTabs.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
              <Count n={t.count ?? 0} />
            </TabsTrigger>
          ))}
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto pt-3">
          <TabsContent value="params">
            <KeyValueEditor label="Query parameters" rows={d.params} onChange={onParams} />
          </TabsContent>
          <TabsContent value="auth">
            {tab.authRedacted && (
              <p className="mb-3 text-xs text-warning">
                Stored credentials are hidden because you don&apos;t have access to secrets. They
                are still used when you send the request.
              </p>
            )}
            <AuthEditor
              auth={d.auth}
              onChange={(auth) => onPatch({ auth })}
              inheritHint={inheritHint}
            />
          </TabsContent>
          <TabsContent value="headers">
            <HeadersEditor
              draft={d}
              effectiveAuth={effectiveAuth}
              onChange={(headers) => onPatch({ headers })}
            />
          </TabsContent>
          <TabsContent value="body" className="h-full">
            <BodyEditor body={d.body} method={d.method} onChange={(body) => onPatch({ body })} />
          </TabsContent>
          {extraTabs.map((t) => (
            <TabsContent key={t.value} value={t.value} className="h-full">
              {t.content}
            </TabsContent>
          ))}
          <TabsContent value="settings">
            <SettingsEditor settings={d.settings} onChange={(settings) => onPatch({ settings })} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
