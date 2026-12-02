"use client";

import { useState } from "react";
import { computeAutoHeaders, type RequestAuth, type RequestDraft } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { KeyValueEditor } from "./key-value-editor";

const SOURCE_LABEL = { default: "default", body: "from body", auth: "from auth" } as const;

export function HeadersEditor({
  draft,
  effectiveAuth,
  onChange,
}: {
  draft: RequestDraft;
  effectiveAuth: RequestAuth;
  onChange: (headers: RequestDraft["headers"]) => void;
}) {
  const [showAuto, setShowAuto] = useState(true);
  const auto = computeAutoHeaders(draft, effectiveAuth);
  return (
    <div className="grid gap-4">
      <KeyValueEditor
        label="Headers"
        rows={draft.headers}
        onChange={onChange}
        keyPlaceholder="Header"
      />
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            Auto-generated headers ({auto.length})
          </span>
          <Button variant="ghost" size="xs" onClick={() => setShowAuto(!showAuto)}>
            {showAuto ? "Hide" : "Show"}
          </Button>
        </div>
        {showAuto && (
          <div
            className="overflow-hidden rounded-md border text-xs"
            role="table"
            aria-label="Auto-generated headers"
          >
            {auto.map((h) => (
              <div
                role="row"
                key={h.key}
                className="grid grid-cols-[1fr_1fr_90px] items-center border-b px-2 py-1.5 last:border-b-0"
              >
                <span className="truncate font-mono">{h.key}</span>
                <span className="truncate font-mono text-muted-foreground">
                  {h.sensitive ? "••••••••" : h.value}
                </span>
                <span className="text-right text-[11px] text-muted-foreground">
                  {SOURCE_LABEL[h.source]}
                </span>
              </div>
            ))}
            {auto.length === 0 && (
              <p className="px-2 py-1.5 text-muted-foreground">None. Your headers override them.</p>
            )}
          </div>
        )}
        <p className="text-[11px] text-muted-foreground">
          A header you add with the same name replaces the generated one. Content-Length and Host
          are set when the request is sent.
        </p>
      </div>
    </div>
  );
}
