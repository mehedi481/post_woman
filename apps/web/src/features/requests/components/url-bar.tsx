"use client";

import { SendIcon, SquareIcon } from "lucide-react";
import { HTTP_METHODS, type HttpMethod } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useVariableValues } from "../lib/use-variable-values";
import { useTabs } from "../store/tabs-context";
import { methodColor } from "./method-badge";
import { VariableInput } from "./variable-input";

export function UrlBar({
  method,
  url,
  loading,
  onMethod,
  onUrl,
  onSend,
  onCancel,
  readOnly,
  collectionId = null,
}: {
  method: HttpMethod;
  url: string;
  loading: boolean;
  onMethod: (m: HttpMethod) => void;
  onUrl: (u: string) => void;
  onSend: () => void;
  onCancel: () => void;
  readOnly?: boolean;
  /** Collection of the saved request, for collection-variable hints. */
  collectionId?: string | null;
}) {
  const workspaceId = useTabs((s) => s.workspaceId);
  const environmentId = useTabs((s) => s.activeEnvironmentId);
  const { lookup, environmentName } = useVariableValues(workspaceId, environmentId, collectionId);
  return (
    <div className="flex items-center gap-2">
      <div className="flex min-w-0 flex-1 items-center rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring/40">
        <Select value={method} onValueChange={(v) => onMethod(v as HttpMethod)} disabled={readOnly}>
          <SelectTrigger
            aria-label="HTTP method"
            className={cn(
              "h-8 w-28 shrink-0 rounded-r-none border-0 border-r bg-transparent font-mono text-xs font-semibold shadow-none",
              methodColor(method),
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HTTP_METHODS.map((m) => (
              <SelectItem
                key={m}
                value={m}
                className={cn("font-mono text-xs font-semibold", methodColor(m))}
              >
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <VariableInput
          aria-label="Request URL"
          placeholder="https://api.example.com/v1/users  or  {{base_url}}/users"
          value={url}
          onValueChange={onUrl}
          lookup={lookup}
          environmentName={environmentName}
          spellCheck={false}
          autoComplete="off"
          readOnly={readOnly}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!loading) onSend();
            }
          }}
        />
      </div>
      {loading ? (
        <Button variant="outline" onClick={onCancel} className="w-24">
          <SquareIcon /> Cancel
        </Button>
      ) : (
        <Button onClick={onSend} className="w-24" title="Send (Ctrl/⌘ + Enter)">
          <SendIcon /> Send
        </Button>
      )}
    </div>
  );
}
