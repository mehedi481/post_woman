import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { FastifyInstance } from "fastify";
import WebSocket, { WebSocketServer, type RawData } from "ws";
import { z } from "zod";
import { verifyInternalToken } from "@post-woman/shared/server";
import type { Config } from "../../config";
import { cookieHeaderFor } from "../cookies/jar";
import { assertUrlAllowed, BlockedDestinationError, createGuardedLookup } from "../security/guard";
import type { IpPolicyOptions } from "../security/ip-policy";

/**
 * WebSocket relay: browser ⇄ execution service ⇄ target. The browser authenticates with a
 * single-use ticket (aud "ws") minted by apps/web, so only workspace members can open
 * sessions; the target connection goes through the same SSRF guard as HTTP requests.
 */

const MAX_MESSAGE_BYTES = 1024 * 1024;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_SESSION_MS = 60 * 60 * 1000;
const CONNECT_TIMEOUT_MS = 15_000;

const clientFrame = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("connect"),
    url: z.string().max(8192),
    headers: z
      .array(z.tuple([z.string().max(256), z.string().max(8192)]))
      .max(50)
      .default([]),
    protocols: z.array(z.string().max(128)).max(10).default([]),
    verifySsl: z.boolean().default(true),
    cookies: z.array(z.any()).max(500).default([]),
  }),
  z.object({
    type: z.literal("send"),
    data: z.string().max(MAX_MESSAGE_BYTES * 2),
    binary: z.boolean().default(false),
  }),
  z.object({
    type: z.literal("close"),
    code: z.number().int().min(1000).max(4999).optional(),
    reason: z.string().max(120).optional(),
  }),
]);

const FORBIDDEN_HEADERS = new Set([
  "host",
  "connection",
  "upgrade",
  "sec-websocket-key",
  "sec-websocket-version",
  "sec-websocket-extensions",
  "sec-websocket-protocol",
  "content-length",
]);

export function registerWebSocketGateway(
  app: FastifyInstance,
  deps: { config: Config; policy: IpPolicyOptions },
) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES * 2 });
  const usedTickets = new Map<string, number>();
  const perUser = new Map<string, number>();
  const allowedOrigins = new Set(
    deps.config.EXECUTION_WS_ALLOWED_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

  const reject = (socket: Duplex, status: number, msg: string) => {
    socket.write(`HTTP/1.1 ${status} ${msg}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  };

  app.server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "/", "http://internal");
    if (url.pathname !== "/v1/ws") return reject(socket, 404, "Not Found");
    const origin = req.headers.origin;
    if (!origin || !allowedOrigins.has(origin)) return reject(socket, 403, "Forbidden");
    const ticket = url.searchParams.get("ticket") ?? "";
    const claims = verifyInternalToken(deps.config.INTERNAL_SERVICE_SECRET, ticket, "ws");
    if (!claims) return reject(socket, 401, "Unauthorized");
    // Single use: a leaked ticket cannot be replayed.
    const now = Date.now();
    for (const [k, exp] of usedTickets) if (exp * 1000 < now) usedTickets.delete(k);
    if (usedTickets.has(claims.jti)) return reject(socket, 401, "Unauthorized");
    usedTickets.set(claims.jti, claims.exp);
    if ((perUser.get(claims.sub) ?? 0) >= deps.config.EXECUTION_MAX_WS_PER_USER)
      return reject(socket, 429, "Too Many Requests");

    wss.handleUpgrade(req, socket, head, (client) => {
      perUser.set(claims.sub, (perUser.get(claims.sub) ?? 0) + 1);
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        const n = (perUser.get(claims.sub) ?? 1) - 1;
        if (n <= 0) perUser.delete(claims.sub);
        else perUser.set(claims.sub, n);
      };
      handleSession(client, deps.policy, () => {
        release();
        app.log.info({ user: claims.sub, workspace: claims.wid }, "websocket session closed");
      });
    });
  });

  app.addHook("onClose", async () => {
    for (const c of wss.clients) c.terminate();
    wss.close();
  });
}

function send(client: WebSocket, frame: Record<string, unknown>) {
  if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(frame));
}

function handleSession(client: WebSocket, policy: IpPolicyOptions, onDone: () => void) {
  let target: WebSocket | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const sessionTimer = setTimeout(
    () => shutdown(4000, "Maximum session duration reached"),
    MAX_SESSION_MS,
  );
  const touch = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(
      () => shutdown(4001, "Closed after 10 minutes of inactivity"),
      IDLE_TIMEOUT_MS,
    );
  };
  touch();

  let finished = false;
  function shutdown(code: number, reason: string) {
    if (finished) return;
    finished = true;
    clearTimeout(idleTimer);
    clearTimeout(sessionTimer);
    try {
      target?.terminate();
    } catch {
      /* ignore */
    }
    send(client, { type: "close", code, reason });
    client.close(1000);
    onDone();
  }

  client.on("message", (raw: RawData) => {
    touch();
    let frame: z.infer<typeof clientFrame>;
    try {
      frame = clientFrame.parse(JSON.parse(raw.toString()));
    } catch {
      send(client, { type: "error", message: "Invalid frame" });
      return;
    }
    if (frame.type === "connect") {
      if (target) {
        send(client, { type: "error", message: "Already connected" });
        return;
      }
      let url: URL;
      try {
        url = new URL(frame.url);
        if (url.protocol !== "ws:" && url.protocol !== "wss:")
          throw new Error("Use a ws:// or wss:// URL");
        assertUrlAllowed(url, policy);
      } catch (err) {
        send(client, {
          type: "error",
          message: err instanceof Error ? err.message : "Invalid URL",
        });
        shutdown(4002, "Connection refused");
        return;
      }
      const headers: Record<string, string> = {};
      for (const [k, v] of frame.headers) {
        if (!FORBIDDEN_HEADERS.has(k.toLowerCase()) && !/[\r\n]/.test(v)) headers[k] = v;
      }
      const cookie = cookieHeaderFor(url, frame.cookies);
      if (cookie && !Object.keys(headers).some((k) => k.toLowerCase() === "cookie"))
        headers.Cookie = cookie;
      const started = Date.now();
      target = new WebSocket(url, frame.protocols.length ? frame.protocols : undefined, {
        headers,
        lookup: createGuardedLookup(policy),
        rejectUnauthorized: frame.verifySsl,
        handshakeTimeout: CONNECT_TIMEOUT_MS,
        followRedirects: false,
        maxPayload: MAX_MESSAGE_BYTES,
        perMessageDeflate: false,
      });
      target.on("open", () =>
        send(client, { type: "open", protocol: target?.protocol ?? "", ms: Date.now() - started }),
      );
      target.on("message", (data: RawData, isBinary: boolean) => {
        touch();
        const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
        send(
          client,
          isBinary
            ? { type: "message", binary: true, data: buf.toString("base64"), size: buf.length }
            : { type: "message", binary: false, data: buf.toString("utf8"), size: buf.length },
        );
      });
      target.on("unexpected-response", (_req, res) => {
        send(client, {
          type: "error",
          message: `Server rejected the WebSocket handshake with HTTP ${res.statusCode}`,
        });
        shutdown(4003, "Handshake rejected");
      });
      target.on("error", (err: Error & { code?: string; cause?: unknown }) => {
        const blocked =
          err instanceof BlockedDestinationError || err.cause instanceof BlockedDestinationError;
        send(client, {
          type: "error",
          message: blocked ? err.message : `Connection error: ${err.message}`,
        });
      });
      target.on("close", (code: number, reason: Buffer) =>
        shutdown(
          code === 1005 || code === 1006 ? 4004 : code,
          reason.toString() || "Remote closed the connection",
        ),
      );
      return;
    }
    if (frame.type === "send") {
      if (!target || target.readyState !== WebSocket.OPEN) {
        send(client, { type: "error", message: "Not connected" });
        return;
      }
      const payload = frame.binary ? Buffer.from(frame.data, "base64") : frame.data;
      const size = typeof payload === "string" ? Buffer.byteLength(payload) : payload.length;
      if (size > MAX_MESSAGE_BYTES) {
        send(client, { type: "error", message: "Message exceeds 1 MB" });
        return;
      }
      target.send(payload, { binary: frame.binary });
      return;
    }
    if (frame.type === "close") {
      try {
        target?.close(frame.code ?? 1000, frame.reason);
      } catch {
        /* ignore */
      }
      setTimeout(() => shutdown(frame.code ?? 1000, frame.reason ?? "Closed by user"), 1000);
    }
  });
  client.on("close", () => shutdown(1000, "Client disconnected"));
  client.on("error", () => shutdown(1011, "Client error"));
}
