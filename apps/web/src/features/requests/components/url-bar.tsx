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
import { methodColor } from "./method-badge";

export function UrlBar({
  method,
  url,
  loading,
  onMethod,
  onUrl,
  onSend,
  onCancel,
  readOnly,
}: {
  method: HttpMethod;
  url: string;
  loading: boolean;
  onMethod: (m: HttpMethod) => void;
  onUrl: (u: string) => void;
  onSend: () => void;
  onCancel: () => void;
  readOnly?: boolean;
}) {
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
        <input
          aria-label="Request URL"
          className="h-8 min-w-0 flex-1 bg-transparent px-3 font-mono text-[13px] outline-none placeholder:text-muted-foreground/60"
          placeholder="https://api.example.com/v1/users  or  {{base_url}}/users"
          value={url}
          spellCheck={false}
          autoComplete="off"
          readOnly={readOnly}
          onChange={(e) => onUrl(e.target.value)}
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
