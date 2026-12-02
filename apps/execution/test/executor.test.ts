import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ExecuteHttpRequest, ExecutionResult } from "@post-woman/shared";
import { signInternalToken } from "@post-woman/shared/server";
import { loadConfig } from "../src/config";
import { executeHttp } from "../src/modules/http/executor";
import { parseCidrs } from "../src/modules/security/ip-policy";
import { buildServer } from "../src/server";

let server: http.Server;
let base: string;
let altBase: string; // same server, different origin (localhost vs 127.0.0.1)
const seen: { url: string; method: string; headers: http.IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ url: req.url ?? "", method: req.method ?? "", headers: req.headers, body });
      const u = new URL(req.url ?? "/", "http://x");
      switch (u.pathname) {
        case "/json":
          res.setHeader("content-type", "application/json");
          res.setHeader("set-cookie", ["sid=abc; Path=/; HttpOnly", "theme=dark; Path=/json"]);
          res.end(JSON.stringify({ ok: true, method: req.method }));
          return;
        case "/echo":
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ method: req.method, headers: req.headers, body }));
          return;
        case "/redirect-303":
          res.statusCode = 303;
          res.setHeader("location", "/echo");
          res.end();
          return;
        case "/redirect-cross":
          res.statusCode = 302;
          res.setHeader("location", `${altBase}/echo`);
          res.end();
          return;
        case "/loop":
          res.statusCode = 302;
          res.setHeader("location", "/loop");
          res.end();
          return;
        case "/big":
          res.end(Buffer.alloc(5000, 97));
          return;
        case "/slow":
          setTimeout(() => res.end("late"), 2000);
          return;
        case "/needs-cookie":
          res.end(req.headers.cookie ?? "none");
          return;
        default:
          res.statusCode = 404;
          res.end("nope");
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}`;
  altBase = `http://localhost:${port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const localPolicy = {
  allowPrivateNetworks: false,
  allowedCidrs: parseCidrs("127.0.0.0/8,::1/128"),
};
const strictPolicy = { allowPrivateNetworks: false, allowedCidrs: [] };

function req(over: Partial<ExecuteHttpRequest>): ExecuteHttpRequest {
  return {
    method: "GET",
    url: `${base}/json`,
    headers: [],
    body: { kind: "none" },
    timeoutMs: 5000,
    followRedirects: true,
    maxRedirects: 5,
    verifySsl: true,
    cookies: [],
    proxy: null,
    ...over,
  };
}

const run = (
  r: ExecuteHttpRequest,
  policy = localPolicy,
  signal = new AbortController().signal,
  max = 1024 * 1024,
) => executeHttp(r, { policy, maxResponseBytes: max }, signal);

function json(result: ExecutionResult) {
  if (!result.ok) throw new Error(result.error.message);
  return JSON.parse(Buffer.from(result.bodyBase64, "base64").toString("utf8")) as Record<
    string,
    unknown
  >;
}

describe("executeHttp", () => {
  it("executes a GET and reports status, headers, size, cookies", async () => {
    const r = await run(req({}));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.status).toBe(200);
    expect(r.statusText).toBe("OK");
    expect(r.contentType).toBe("application/json");
    expect(json(r)).toEqual({ ok: true, method: "GET" });
    expect(r.size).toBeGreaterThan(0);
    expect(r.remoteAddress).toBeNull(); // IP literal: no DNS lookup
    expect(r.setCookies.map((c) => c.name).sort()).toEqual(["sid", "theme"]);
  });

  it("supports every method and sends bodies", async () => {
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) {
      const r = await run(
        req({
          method,
          url: `${base}/echo`,
          body: method === "GET" ? { kind: "none" } : { kind: "text", content: "hi" },
        }),
      );
      expect(json(r).method).toBe(method);
      if (method !== "GET" && method !== "OPTIONS") expect(json(r).body).toBe("hi");
    }
    const head = await run(req({ method: "HEAD", url: `${base}/json` }));
    expect(head.ok && head.status).toBe(200);
  });

  it("encodes multipart bodies with files", async () => {
    const r = await run(
      req({
        method: "POST",
        url: `${base}/echo`,
        body: {
          kind: "multipart",
          parts: [
            { name: "a", value: "1" },
            {
              name: "f",
              fileBase64: Buffer.from("FILEDATA").toString("base64"),
              fileName: "x.txt",
              contentType: "text/plain",
            },
          ],
        },
      }),
    );
    const echoed = json(r);
    expect(String((echoed.headers as Record<string, string>)["content-type"])).toMatch(
      /^multipart\/form-data; boundary=/,
    );
    expect(echoed.body).toContain('name="f"; filename="x.txt"');
    expect(echoed.body).toContain("FILEDATA");
  });

  it("turns POST into GET on 303 and drops the body", async () => {
    const r = await run(
      req({
        method: "POST",
        url: `${base}/redirect-303`,
        body: { kind: "text", content: "x" },
        headers: [["Content-Type", "text/plain"]],
      }),
    );
    expect(r.ok && r.redirects).toEqual([{ url: `${base}/redirect-303`, status: 303 }]);
    expect(json(r).method).toBe("GET");
    expect(json(r).body).toBe("");
  });

  it("strips credentials on cross-origin redirects", async () => {
    const r = await run(
      req({
        url: `${base}/redirect-cross`,
        headers: [
          ["Authorization", "Bearer secret"],
          ["X-Keep", "1"],
        ],
      }),
    );
    const headers = json(r).headers as Record<string, string>;
    expect(headers.authorization).toBeUndefined();
    expect(headers["x-keep"]).toBe("1");
  });

  it("does not follow redirects when disabled", async () => {
    const r = await run(req({ url: `${base}/redirect-303`, followRedirects: false }));
    expect(r.ok && r.status).toBe(303);
  });

  it("detects redirect loops", async () => {
    const r = await run(req({ url: `${base}/loop` }));
    expect(!r.ok && r.error.code).toBe("TOO_MANY_REDIRECTS");
  });

  it("truncates oversized responses", async () => {
    const r = await run(
      req({ url: `${base}/big` }),
      localPolicy,
      new AbortController().signal,
      1000,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.truncated).toBe(true);
    expect(Buffer.from(r.bodyBase64, "base64").length).toBe(1000);
  });

  it("times out", async () => {
    const r = await run(req({ url: `${base}/slow`, timeoutMs: 300 }));
    expect(!r.ok && r.error.code).toBe("TIMEOUT");
  });

  it("cancels when the caller aborts", async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 150);
    const r = await run(req({ url: `${base}/slow` }), localPolicy, ac.signal);
    expect(!r.ok && r.error.code).toBe("CANCELLED");
  });

  it("applies cookies from the jar", async () => {
    const r = await run(
      req({
        url: `${base}/needs-cookie`,
        cookies: [
          {
            name: "sid",
            value: "zzz",
            domain: "127.0.0.1",
            path: "/",
            expiresAt: null,
            secure: false,
            httpOnly: true,
            sameSite: null,
            hostOnly: true,
          },
        ],
      }),
    );
    expect(r.ok && Buffer.from(r.bodyBase64, "base64").toString()).toBe("sid=zzz");
  });

  it("blocks private destinations under the default policy, including via DNS and redirects", async () => {
    const direct = await run(req({ url: `${base}/json` }), strictPolicy);
    expect(!direct.ok && direct.error.code).toBe("BLOCKED_DESTINATION");
    const viaDns = await run(req({ url: `${altBase}/json` }), strictPolicy);
    expect(!viaDns.ok && viaDns.error.code).toBe("BLOCKED_DESTINATION");
  });

  it("revalidates redirect targets", async () => {
    // The first hop (IP literal 127.0.0.1) is allowed; the redirect goes to a *.localhost name
    // whose resolution is not in the allowlist, so the second hop must be refused.
    const only127 = { allowPrivateNetworks: false, allowedCidrs: parseCidrs("127.0.0.1/32") };
    const port = new URL(base).port;
    const redirector = http.createServer((_q, s) => {
      s.statusCode = 302;
      s.setHeader("location", `http://blocked.localhost:${port}/echo`);
      s.end();
    });
    await new Promise<void>((r) => redirector.listen(0, "127.0.0.1", r));
    const rport = (redirector.address() as AddressInfo).port;
    const r = await run(req({ url: `http://127.0.0.1:${rport}/` }), {
      ...only127,
      allowedCidrs: parseCidrs("127.0.0.1/32"),
    });
    redirector.close();
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(["BLOCKED_DESTINATION", "DNS_FAILURE"]).toContain(r.error.code);
      expect(r.redirects).toHaveLength(1);
    }
  });

  it("reports DNS failures and connection failures", async () => {
    const dns = await run(req({ url: "http://no-such-host.invalid/" }));
    expect(!dns.ok && dns.error.code).toBe("DNS_FAILURE");
    const refused = await run(req({ url: "http://127.0.0.1:1/" }));
    expect(!refused.ok && refused.error.code).toBe("CONNECTION_FAILED");
  });
});

describe("server", () => {
  const secret = "s".repeat(40);
  const config = loadConfig({
    NODE_ENV: "test",
    INTERNAL_SERVICE_SECRET: secret,
    EXECUTION_ALLOWED_CIDRS: "127.0.0.0/8",
    EXECUTION_RATE_LIMIT_PER_MINUTE: "3",
  });

  it("rejects missing or invalid tokens", async () => {
    const { app } = await buildServer(config);
    const none = await app.inject({ method: "POST", url: "/v1/http/execute", payload: req({}) });
    expect(none.statusCode).toBe(401);
    const bad = await app.inject({
      method: "POST",
      url: "/v1/http/execute",
      headers: { authorization: "Bearer nope" },
      payload: req({}),
    });
    expect(bad.statusCode).toBe(401);
    const wsTok = signInternalToken(secret, { sub: "u", wid: "w", aud: "ws" });
    const wrongAud = await app.inject({
      method: "POST",
      url: "/v1/http/execute",
      headers: { authorization: `Bearer ${wsTok}` },
      payload: req({}),
    });
    expect(wrongAud.statusCode).toBe(401);
    await app.close();
  });

  it("executes with a valid token, validates input and rate limits per user", async () => {
    const { app } = await buildServer(config);
    const auth = {
      authorization: `Bearer ${signInternalToken(secret, { sub: "user-1", wid: "w", aud: "http" })}`,
    };
    const invalid = await app.inject({
      method: "POST",
      url: "/v1/http/execute",
      headers: auth,
      payload: { method: "TRACE" },
    });
    expect(invalid.statusCode).toBe(422);
    const results = [];
    for (let i = 0; i < 4; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/v1/http/execute",
        headers: auth,
        payload: req({}),
      });
      results.push(r.json() as ExecutionResult);
    }
    // Limit is 3/min; validation failures are rejected before the limiter, so 3 succeed.
    expect(results.slice(0, 3).every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => !r.ok && r.error.code === "RATE_LIMITED").length).toBe(1);
    await app.close();
  });
});
