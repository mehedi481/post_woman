import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket, { WebSocketServer } from "ws";
import { signInternalToken } from "@post-woman/shared/server";
import { loadConfig } from "../src/config";
import { buildServer } from "../src/server";

const secret = "w".repeat(40);
const ORIGIN = "http://localhost:3000";
let target: WebSocketServer;
let targetUrl: string;

beforeAll(async () => {
  target = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  target.on("connection", (ws, req) => {
    ws.send(`hello ${req.headers["x-test"] ?? ""}`.trim());
    ws.on("message", (data, binary) =>
      ws.send(binary ? data : `echo:${data.toString()}`, { binary }),
    );
  });
  await new Promise<void>((r) => target.once("listening", () => r()));
  targetUrl = `ws://127.0.0.1:${(target.address() as AddressInfo).port}`;
});
afterAll(() => target.close());

async function startExec(extra: Record<string, string> = {}) {
  const config = loadConfig({
    NODE_ENV: "test",
    INTERNAL_SERVICE_SECRET: secret,
    EXECUTION_WS_ALLOWED_ORIGINS: ORIGIN,
    ...extra,
  });
  const { app } = await buildServer(config);
  await app.listen({ host: "127.0.0.1", port: 0 });
  const port = (app.server.address() as AddressInfo).port;
  return { app, base: `ws://127.0.0.1:${port}/v1/ws` };
}

function openClient(url: string, origin = ORIGIN) {
  const ws = new WebSocket(url, { headers: { origin } });
  const frames: Record<string, unknown>[] = [];
  ws.on("message", (d) => frames.push(JSON.parse(d.toString())));
  const status = new Promise<number>((resolve) => {
    ws.on("unexpected-response", (_req, res) => resolve(res.statusCode ?? 0));
    ws.on("open", () => resolve(101));
  });
  return { ws, frames, status };
}

const waitFor = async (pred: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!pred()) {
    if (Date.now() > end) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe("websocket gateway", () => {
  it("relays text and binary messages with custom headers", async () => {
    const { app, base } = await startExec({ EXECUTION_ALLOWED_CIDRS: "127.0.0.0/8" });
    const ticket = signInternalToken(secret, { sub: "u1", wid: "w1", aud: "ws" }, 30);
    const c = openClient(`${base}?ticket=${encodeURIComponent(ticket)}`);
    expect(await c.status).toBe(101);
    c.ws.send(JSON.stringify({ type: "connect", url: targetUrl, headers: [["X-Test", "abc"]] }));
    await waitFor(() => c.frames.some((f) => f.type === "open"));
    await waitFor(() => c.frames.some((f) => f.type === "message" && f.data === "hello abc"));
    c.ws.send(JSON.stringify({ type: "send", data: "ping" }));
    await waitFor(() => c.frames.some((f) => f.data === "echo:ping"));
    c.ws.send(
      JSON.stringify({
        type: "send",
        data: Buffer.from([1, 2, 3]).toString("base64"),
        binary: true,
      }),
    );
    await waitFor(() => c.frames.some((f) => f.binary === true && f.data === "AQID"));
    c.ws.send(JSON.stringify({ type: "close" }));
    await waitFor(() => c.frames.some((f) => f.type === "close"));
    c.ws.close();
    await app.close();
  });

  it("rejects bad tickets, wrong origins and replayed tickets", async () => {
    const { app, base } = await startExec({ EXECUTION_ALLOWED_CIDRS: "127.0.0.0/8" });
    expect(await openClient(`${base}?ticket=bogus`).status).toBe(401);
    const httpToken = signInternalToken(secret, { sub: "u1", wid: "w1", aud: "http" });
    expect(await openClient(`${base}?ticket=${httpToken}`).status).toBe(401);
    const ticket = signInternalToken(secret, { sub: "u1", wid: "w1", aud: "ws" }, 30);
    expect(await openClient(`${base}?ticket=${ticket}`, "https://evil.test").status).toBe(403);
    const first = openClient(`${base}?ticket=${ticket}`);
    expect(await first.status).toBe(101);
    expect(await openClient(`${base}?ticket=${ticket}`).status).toBe(401);
    first.ws.close();
    await app.close();
  });

  it("blocks private targets under the default policy", async () => {
    const { app, base } = await startExec();
    const ticket = signInternalToken(secret, { sub: "u2", wid: "w1", aud: "ws" }, 30);
    const c = openClient(`${base}?ticket=${ticket}`);
    expect(await c.status).toBe(101);
    c.ws.send(JSON.stringify({ type: "connect", url: targetUrl }));
    await waitFor(() => c.frames.some((f) => f.type === "error"));
    expect(String(c.frames.find((f) => f.type === "error")?.message)).toMatch(/not allowed/);
    c.ws.send(JSON.stringify({ type: "connect", url: "ws://169.254.169.254/" }));
    c.ws.close();
    await app.close();
  });
});
