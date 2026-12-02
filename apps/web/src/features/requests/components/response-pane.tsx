"use client";

import type { editor } from "monaco-editor";
import {
  CopyIcon,
  DownloadIcon,
  Loader2Icon,
  SearchIcon,
  SendIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { ExecutionFailure, ExecutionSuccess } from "@post-woman/shared";
import { CodeEditor } from "@/components/code-editor/code-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  base64ToBytes,
  classifyBody,
  decodeText,
  downloadBytes,
  extensionFor,
  formatBytes,
  formatDuration,
  prettyJson,
  statusTone,
  type BodyKind,
} from "../lib/response";
import type { ResponseState } from "../store/tabs-store";
import { JsonTree } from "./json-tree";

const TONE: Record<ReturnType<typeof statusTone>, string> = {
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
};

const ERROR_TITLE: Record<string, string> = {
  INVALID_URL: "Invalid request",
  UNSUPPORTED_SCHEME: "Unsupported protocol",
  BLOCKED_DESTINATION: "Destination blocked",
  DNS_FAILURE: "Could not resolve host",
  CONNECTION_FAILED: "Connection failed",
  TLS_ERROR: "SSL/TLS error",
  TIMEOUT: "Request timed out",
  CANCELLED: "Request cancelled",
  TOO_MANY_REDIRECTS: "Too many redirects",
  RATE_LIMITED: "Rate limited",
  REQUEST_TOO_LARGE: "Request too large",
  INTERNAL: "Something went wrong",
};

const ERROR_HINT: Partial<Record<string, string>> = {
  BLOCKED_DESTINATION:
    "For security, this server blocks requests to private, loopback and cloud-metadata addresses. An administrator can allow private networks with EXECUTION_ALLOW_PRIVATE_NETWORKS or EXECUTION_ALLOWED_CIDRS.",
  TIMEOUT: "Increase the timeout in the request Settings tab if the server is slow.",
  DNS_FAILURE: "Check the host name for typos and that it is publicly resolvable.",
};

const MONACO_LANG: Partial<Record<BodyKind, string>> = {
  json: "json",
  html: "html",
  xml: "xml",
  javascript: "javascript",
  css: "css",
  text: "plaintext",
};

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  return <span className="font-mono tabular-nums">{formatDuration(Math.max(0, now - since))}</span>;
}

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
      <SendIcon className="size-5" />
      <p>Send the request to see the response here.</p>
      <p className="text-xs">
        Press <kbd className="rounded border px-1 font-mono text-[10px]">Enter</kbd> in the URL
        field or <kbd className="rounded border px-1 font-mono text-[10px]">Ctrl/⌘ Enter</kbd>{" "}
        anywhere.
      </p>
    </div>
  );
}

function FailureView({ result }: { result: ExecutionFailure }) {
  return (
    <div className="flex h-full items-start justify-center overflow-y-auto p-6">
      <div
        className="grid max-w-lg gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-4"
        role="alert"
      >
        <div className="flex items-center gap-2 text-sm font-medium text-destructive">
          <TriangleAlertIcon className="size-4" />
          {ERROR_TITLE[result.error.code] ?? "Request failed"}
          <span className="font-mono text-[10px] text-muted-foreground">{result.error.code}</span>
        </div>
        <p className="text-sm break-words">{result.error.message}</p>
        {ERROR_HINT[result.error.code] && (
          <p className="text-xs text-muted-foreground">{ERROR_HINT[result.error.code]}</p>
        )}
        {result.redirects.length > 0 && (
          <p className="text-xs text-muted-foreground">
            After {result.redirects.length} redirect(s):{" "}
            {result.redirects.map((r) => `${r.status} ${r.url}`).join(" → ")}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Elapsed {formatDuration(result.timings.totalMs)}
        </p>
      </div>
    </div>
  );
}

function HeadersTable({ headers, label }: { headers: [string, string][]; label: string }) {
  if (headers.length === 0) return <p className="p-3 text-xs text-muted-foreground">No headers.</p>;
  return (
    <div role="table" aria-label={label} className="m-3 overflow-hidden rounded-md border text-xs">
      {headers.map(([k, v], i) => (
        <div
          role="row"
          key={`${k}-${i}`}
          className="grid grid-cols-[minmax(120px,1fr)_2fr] border-b last:border-b-0"
        >
          <span role="cell" className="truncate px-2 py-1.5 font-mono font-medium" title={k}>
            {k}
          </span>
          <span
            role="cell"
            className="border-l px-2 py-1.5 font-mono break-all text-muted-foreground"
          >
            {v}
          </span>
        </div>
      ))}
    </div>
  );
}

function SuccessView({
  result,
  extraTabs,
  onManageCookies,
}: {
  result: ExecutionSuccess;
  extraTabs: ResponsePaneProps["extraTabs"];
  onManageCookies?: () => void;
}) {
  const bytes = useMemo(() => base64ToBytes(result.bodyBase64), [result.bodyBase64]);
  const kind = useMemo(() => classifyBody(result.contentType, bytes), [result.contentType, bytes]);
  const text = useMemo(
    () => (kind === "image" || kind === "binary" || kind === "pdf" ? "" : decodeText(bytes)),
    [bytes, kind],
  );
  const pretty = useMemo(() => (kind === "json" ? prettyJson(text) : null), [kind, text]);
  const [view, setView] = useState<"pretty" | "raw" | "preview" | "tree">("pretty");
  const [ed, setEd] = useState<editor.IStandaloneCodeEditor | null>(null);
  const imageUrl = useMemo(
    () =>
      kind === "image"
        ? URL.createObjectURL(
            new Blob([bytes.slice().buffer as ArrayBuffer], {
              type: result.contentType ?? "image/*",
            }),
          )
        : null,
    [kind, bytes, result.contentType],
  );
  useEffect(
    () => () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    },
    [imageUrl],
  );

  const tone = statusTone(result.status);
  const canPreview = kind === "html" || kind === "image";
  const copy = async () => {
    await navigator.clipboard.writeText(pretty ?? text);
    toast.success("Response copied");
  };
  const download = () => {
    const name = new URL(result.finalUrl).pathname.split("/").filter(Boolean).pop() ?? "response";
    downloadBytes(
      bytes,
      name.includes(".") ? name : `${name}.${extensionFor(kind, result.contentType)}`,
      result.contentType,
    );
  };

  let body: React.ReactNode;
  if (kind === "empty")
    body = (
      <p className="p-6 text-center text-xs text-muted-foreground">The response has no body.</p>
    );
  else if (kind === "binary" || kind === "pdf") {
    body = (
      <div className="flex flex-col items-center gap-2 p-6 text-xs text-muted-foreground">
        <p>
          Binary response ({result.contentType ?? "unknown type"}, {formatBytes(bytes.length)}).
        </p>
        <Button variant="outline" size="sm" onClick={download}>
          <DownloadIcon /> Download
        </Button>
      </div>
    );
  } else if (kind === "image" && view !== "raw") {
    body = (
      <div className="flex h-full items-center justify-center overflow-auto bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px] p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl ?? ""}
          alt="Response image preview"
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  } else if (view === "tree" && kind === "json") {
    body = <JsonTree text={text} />;
  } else if (view === "preview" && kind === "html") {
    body = (
      // sandbox="" disables scripts, forms, same-origin access and navigation.
      <iframe
        title="HTML preview"
        sandbox=""
        srcDoc={text}
        className="h-full w-full bg-white"
        referrerPolicy="no-referrer"
      />
    );
  } else {
    const showRaw = view === "raw";
    const value = showRaw ? text : (pretty ?? text);
    body = (
      <div className="flex h-full min-h-0 flex-col">
        {kind === "json" && pretty === null && !showRaw && (
          <p className="border-b px-3 py-1 text-[11px] text-warning">
            The response says it is JSON but could not be parsed; showing it as text.
          </p>
        )}
        <div className="min-h-0 flex-1">
          <CodeEditor
            ariaLabel="Response body"
            language={showRaw ? "plaintext" : (MONACO_LANG[kind] ?? "plaintext")}
            value={value}
            readOnly
            onMount={(instance) => setEd(instance)}
          />
        </div>
      </div>
    );
  }

  return (
    <Tabs defaultValue="body" className="flex h-full min-h-0 flex-col gap-0">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b px-3 py-1.5 text-xs">
        <TabsList variant="line" className="h-7">
          <TabsTrigger value="body">Body</TabsTrigger>
          <TabsTrigger value="headers">
            Headers
            <span className="ml-1 text-[10px] text-muted-foreground">{result.headers.length}</span>
          </TabsTrigger>
          <TabsTrigger value="cookies">
            Cookies
            <span className="ml-1 text-[10px] text-muted-foreground">
              {result.setCookies.length}
            </span>
          </TabsTrigger>
          {extraTabs?.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
              {t.badge}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="ml-auto flex flex-wrap items-center gap-3" aria-live="polite">
          <span className={cn("font-mono font-semibold", TONE[tone])} data-testid="response-status">
            {result.status} {result.statusText}
          </span>
          <span className="text-muted-foreground">
            Time{" "}
            <span className="font-mono text-foreground">
              {formatDuration(result.timings.totalMs)}
            </span>
          </span>
          <span className="text-muted-foreground">
            Size <span className="font-mono text-foreground">{formatBytes(result.size)}</span>
          </span>
          {result.truncated && (
            <Badge variant="outline" className="text-warning">
              Truncated
            </Badge>
          )}
          {result.redirects.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant="outline">
                  {result.redirects.length} redirect{result.redirects.length > 1 ? "s" : ""}
                </Badge>
              </TooltipTrigger>
              <TooltipContent className="max-w-sm font-mono text-[11px]">
                {result.redirects.map((r) => `${r.status} ${r.url}`).join("\n→ ")}
                {`\n→ ${result.finalUrl}`}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
      <TabsContent value="body" className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1">
          {(["pretty", "raw", "preview", "tree"] as const).map((v) =>
            v === "tree" && kind !== "json" ? null : (
              <Button
                key={v}
                size="xs"
                variant={view === v ? "secondary" : "ghost"}
                disabled={v === "preview" && !canPreview}
                onClick={() => setView(v)}
              >
                {{ pretty: "Pretty", raw: "Raw", preview: "Preview", tree: "Tree" }[v]}
              </Button>
            ),
          )}
          <span className="ml-2 text-[11px] text-muted-foreground">
            {result.contentType ?? "no content-type"}
          </span>
          <div className="ml-auto flex items-center gap-0.5">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Search response"
              disabled={!ed || view === "preview" || view === "tree"}
              onClick={() => ed?.getAction("actions.find")?.run()}
            >
              <SearchIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Copy response"
              disabled={kind === "binary" || kind === "image" || kind === "empty"}
              onClick={copy}
            >
              <CopyIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Download response"
              disabled={kind === "empty"}
              onClick={download}
            >
              <DownloadIcon />
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1">{body}</div>
      </TabsContent>
      <TabsContent value="headers" className="min-h-0 flex-1 overflow-y-auto">
        <HeadersTable headers={result.headers} label="Response headers" />
      </TabsContent>
      <TabsContent value="cookies" className="min-h-0 flex-1 overflow-y-auto">
        {onManageCookies && (
          <div className="flex justify-end px-3 pt-2">
            <Button variant="outline" size="xs" onClick={onManageCookies}>
              Manage cookies
            </Button>
          </div>
        )}
        {result.setCookies.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground">The response set no cookies.</p>
        ) : (
          <div
            role="table"
            aria-label="Cookies set by response"
            className="m-3 overflow-hidden rounded-md border text-xs"
          >
            {result.setCookies.map((c) => (
              <div
                role="row"
                key={`${c.domain}${c.path}${c.name}`}
                className="grid grid-cols-[1fr_2fr_1fr_1fr] gap-2 border-b px-2 py-1.5 font-mono last:border-b-0"
              >
                <span className="truncate font-medium">{c.name}</span>
                <span className="truncate text-muted-foreground">{c.value}</span>
                <span className="truncate">
                  {c.domain}
                  {c.path}
                </span>
                <span className="text-muted-foreground">
                  {[c.secure && "Secure", c.httpOnly && "HttpOnly", c.sameSite]
                    .filter(Boolean)
                    .join(" ") || "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </TabsContent>
      {extraTabs?.map((t) => (
        <TabsContent key={t.value} value={t.value} className="min-h-0 flex-1 overflow-y-auto">
          {t.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}

export interface ResponsePaneProps {
  response: ResponseState;
  onCancel: () => void;
  onManageCookies?: () => void;
  extraTabs?: { value: string; label: string; badge?: React.ReactNode; content: React.ReactNode }[];
}

export function ResponsePane({
  response,
  onCancel,
  extraTabs,
  onManageCookies,
}: ResponsePaneProps) {
  if (response.status === "idle") return <EmptyState />;
  if (response.status === "loading") {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
        aria-live="polite"
      >
        <Loader2Icon className="size-5 animate-spin" />
        <p>
          Sending request… <Elapsed since={response.startedAt} />
        </p>
        <Button variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      {response.warnings.length > 0 && (
        <div className="border-b bg-warning/10 px-3 py-1.5 text-[11px] text-warning" role="status">
          {response.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1">
        {response.result.ok ? (
          <SuccessView
            key={response.receivedAt}
            result={response.result}
            extraTabs={extraTabs}
            onManageCookies={onManageCookies}
          />
        ) : (
          <FailureView result={response.result} />
        )}
        {!response.result.ok && extraTabs?.length ? (
          <div className="border-t">{extraTabs[0]!.content}</div>
        ) : null}
      </div>
    </div>
  );
}
