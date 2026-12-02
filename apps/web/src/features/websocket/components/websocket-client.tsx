"use client";

import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  PlugIcon,
  PlugZapIcon,
  RotateCwIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CookieRecord, KeyValue } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { KeyValueEditor } from "@/features/requests/components/key-value-editor";
import { formatBytes } from "@/features/requests/lib/response";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type Status = "disconnected" | "connecting" | "open" | "closing";
interface LogEntry {
  id: number;
  dir: "in" | "out" | "system" | "error";
  text: string;
  binary?: boolean;
  size?: number;
  at: number;
}

const MAX_LOG = 1000;

export function WebSocketClient({ workspaceId }: { workspaceId: string }) {
  const [url, setUrl] = useState("wss://");
  const [headers, setHeaders] = useState<KeyValue[]>([]);
  const [protocols, setProtocols] = useState("");
  const [status, setStatus] = useState<Status>("disconnected");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [message, setMessage] = useState("");
  const [binary, setBinary] = useState(false);
  const [autoReconnect, setAutoReconnect] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<{
    id: string;
    sent: number;
    received: number;
    closeCode: number | null;
  } | null>(null);
  const manualCloseRef = useRef(false);
  const seq = useRef(0);
  const logEnd = useRef<HTMLDivElement>(null);

  const push = (e: Omit<LogEntry, "id" | "at">) =>
    setLog((l) => [...l.slice(-(MAX_LOG - 1)), { ...e, id: seq.current++, at: Date.now() }]);
  useEffect(() => {
    // Braces matter: scrollIntoView may return a Promise in newer browsers, which React
    // would treat as an (invalid) effect cleanup.
    void logEnd.current?.scrollIntoView({ block: "end" });
  }, [log.length]);

  const finishSession = () => {
    const s = sessionRef.current;
    sessionRef.current = null;
    if (s)
      void apiFetch(`/api/ws-sessions/${s.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          closeCode: s.closeCode,
          messagesSent: s.sent,
          messagesReceived: s.received,
        }),
      }).catch(() => undefined);
  };

  async function connect() {
    if (socketRef.current) return;
    manualCloseRef.current = false;
    setStatus("connecting");
    push({ dir: "system", text: `Connecting to ${url}…` });
    let session: { sessionId: string; gatewayUrl: string; cookies: CookieRecord[] };
    try {
      session = await apiFetch(`/api/workspaces/${workspaceId}/ws-sessions`, {
        method: "POST",
        body: JSON.stringify({ url }),
      });
    } catch (err) {
      push({ dir: "error", text: err instanceof Error ? err.message : "Could not start session" });
      setStatus("disconnected");
      return;
    }
    sessionRef.current = { id: session.sessionId, sent: 0, received: 0, closeCode: null };
    const ws = new WebSocket(session.gatewayUrl);
    socketRef.current = ws;
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: "connect",
          url,
          headers: headers.filter((h) => h.enabled && h.key).map((h) => [h.key, h.value]),
          protocols: protocols
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean),
          cookies: session.cookies,
        }),
      );
    };
    ws.onmessage = (ev) => {
      let f: {
        type: string;
        data?: string;
        binary?: boolean;
        size?: number;
        message?: string;
        code?: number;
        reason?: string;
        ms?: number;
        protocol?: string;
      };
      try {
        f = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (f.type === "open") {
        setStatus("open");
        push({
          dir: "system",
          text: `Connected in ${f.ms ?? 0} ms${f.protocol ? ` (protocol ${f.protocol})` : ""}`,
        });
      } else if (f.type === "message") {
        if (sessionRef.current) sessionRef.current.received++;
        push({ dir: "in", text: f.data ?? "", binary: f.binary, size: f.size });
      } else if (f.type === "error") {
        push({ dir: "error", text: f.message ?? "Error" });
      } else if (f.type === "close") {
        if (sessionRef.current) sessionRef.current.closeCode = f.code ?? null;
        push({
          dir: "system",
          text: `Closed (${f.code ?? "?"}${f.reason ? `: ${f.reason}` : ""})`,
        });
      }
    };
    ws.onclose = () => {
      socketRef.current = null;
      setStatus("disconnected");
      finishSession();
      if (autoReconnectRef.current && !manualCloseRef.current) {
        push({ dir: "system", text: "Reconnecting in 3 s…" });
        setTimeout(() => void connect(), 3000);
      }
    };
    ws.onerror = () =>
      push({ dir: "error", text: "Could not reach the execution service WebSocket gateway" });
  }

  const autoReconnectRef = useRef(autoReconnect);
  useEffect(() => {
    autoReconnectRef.current = autoReconnect;
  }, [autoReconnect]);

  function disconnect() {
    manualCloseRef.current = true;
    const ws = socketRef.current;
    if (!ws) return;
    setStatus("closing");
    if (ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: "close", code: 1000, reason: "Closed by user" }));
    setTimeout(() => ws.close(), 1500);
  }

  function sendMessage() {
    const ws = socketRef.current;
    if (!ws || status !== "open" || !message) return;
    if (binary && !/^[A-Za-z0-9+/=\s]*$/.test(message)) {
      push({ dir: "error", text: "Binary messages must be base64-encoded" });
      return;
    }
    ws.send(
      JSON.stringify({ type: "send", data: binary ? message.replace(/\s/g, "") : message, binary }),
    );
    if (sessionRef.current) sessionRef.current.sent++;
    push({
      dir: "out",
      text: message,
      binary,
      size: binary
        ? Math.floor((message.replace(/\s/g, "").length * 3) / 4)
        : new TextEncoder().encode(message).length,
    });
  }

  useEffect(
    () => () => {
      manualCloseRef.current = true;
      socketRef.current?.close();
    },
    [],
  );

  const statusColor = {
    disconnected: "bg-muted-foreground",
    connecting: "bg-warning animate-pulse",
    open: "bg-success",
    closing: "bg-warning",
  }[status];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid gap-3 border-b p-3">
        <div className="flex items-center gap-2">
          <span
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
            aria-live="polite"
          >
            <span className={cn("size-2 rounded-full", statusColor)} aria-hidden="true" /> {status}
          </span>
          <input
            aria-label="WebSocket URL"
            className="h-8 min-w-0 flex-1 rounded-md border bg-background px-3 font-mono text-[13px] outline-none focus:ring-2 focus:ring-ring/40"
            value={url}
            spellCheck={false}
            readOnly={status !== "disconnected"}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && status === "disconnected" && void connect()}
          />
          {status === "disconnected" ? (
            <Button onClick={() => void connect()} className="w-32">
              <PlugZapIcon /> Connect
            </Button>
          ) : (
            <Button variant="outline" onClick={disconnect} className="w-32">
              <PlugIcon /> Disconnect
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Reconnect"
            disabled={status === "connecting"}
            onClick={() => {
              disconnect();
              setTimeout(() => void connect(), 1800);
            }}
          >
            <RotateCwIcon />
          </Button>
        </div>
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Handshake options</summary>
          <div className="grid gap-3 pt-2">
            <KeyValueEditor
              label="Handshake headers"
              rows={headers}
              onChange={setHeaders}
              keyPlaceholder="Header"
              showDescription={false}
            />
            <label className="grid gap-1">
              <span className="text-muted-foreground">Subprotocols (comma-separated)</span>
              <input
                className="h-7 rounded-md border bg-background px-2 font-mono"
                value={protocols}
                onChange={(e) => setProtocols(e.target.value)}
              />
            </label>
            <label className="flex items-center gap-2">
              <Switch checked={autoReconnect} onCheckedChange={setAutoReconnect} /> Reconnect
              automatically when the connection drops
            </label>
            <p className="text-muted-foreground">
              Connections go through the server-side execution service, with the same destination
              security checks as HTTP requests. Messages are not stored.
            </p>
          </div>
        </details>
      </div>
      <div className="flex items-center justify-between border-b px-3 py-1 text-xs text-muted-foreground">
        <span>Messages ({log.filter((l) => l.dir === "in" || l.dir === "out").length})</span>
        <Button variant="ghost" size="xs" onClick={() => setLog([])}>
          <Trash2Icon /> Clear
        </Button>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto p-2 font-mono text-xs"
        role="log"
        aria-label="WebSocket messages"
      >
        {log.length === 0 && (
          <p className="p-4 text-center font-sans text-muted-foreground">
            Connect to a WebSocket server to exchange messages.
          </p>
        )}
        {log.map((e) => (
          <div
            key={e.id}
            className={cn(
              "flex gap-2 rounded px-2 py-1",
              e.dir === "error" && "text-destructive",
              e.dir === "system" && "text-muted-foreground",
            )}
          >
            <span className="w-20 shrink-0 text-muted-foreground tabular-nums">
              {new Date(e.at).toLocaleTimeString()}
            </span>
            {e.dir === "in" ? (
              <ArrowDownLeftIcon className="size-3.5 shrink-0 text-success" aria-label="Received" />
            ) : e.dir === "out" ? (
              <ArrowUpRightIcon className="size-3.5 shrink-0 text-primary" aria-label="Sent" />
            ) : (
              <span className="w-3.5 shrink-0" />
            )}
            <span className="min-w-0 flex-1 break-all whitespace-pre-wrap">
              {e.binary ? `[binary base64] ${e.text}` : e.text}
            </span>
            {e.size !== undefined && (
              <span className="shrink-0 text-muted-foreground">{formatBytes(e.size)}</span>
            )}
          </div>
        ))}
        <div ref={logEnd} />
      </div>
      <div className="grid gap-2 border-t p-3">
        <Textarea
          aria-label="Message"
          rows={3}
          className="font-mono text-xs"
          placeholder={binary ? "Base64-encoded bytes" : "Message text (Ctrl/⌘ + Enter to send)"}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              sendMessage();
            }
          }}
        />
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs">
            <Switch checked={binary} onCheckedChange={setBinary} aria-label="Binary message" />{" "}
            Binary (base64)
          </label>
          <Button onClick={sendMessage} disabled={status !== "open" || !message}>
            <SendIcon /> Send
          </Button>
        </div>
      </div>
    </div>
  );
}
