import { Agent, ProxyAgent, request, type Dispatcher } from "undici";
import type {
  CookieRecord,
  ExecuteHttpRequest,
  ExecutionErrorCode,
  ExecutionResult,
  RedirectHop,
} from "@post-woman/shared";
import { cookieHeaderFor, mergeCookies, parseSetCookie } from "../cookies/jar";
import { assertUrlAllowed, createGuardedLookup, BlockedDestinationError } from "../security/guard";
import type { IpPolicyOptions } from "../security/ip-policy";
import { classifyError } from "./errors";
import { encodeMultipart } from "./multipart";

export interface ExecutorOptions {
  policy: IpPolicyOptions;
  maxResponseBytes: number;
}

/**
 * Through a proxy, the proxy resolves the target, so DNS pinning is impossible. We still
 * resolve the name ourselves and refuse blocked addresses. A name that only the proxy can
 * resolve (internal DNS) is allowed through; see docs/security/overview.md.
 */
async function assertProxiedTargetAllowed(url: URL, policy: IpPolicyOptions): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  await new Promise<void>((resolve, reject) => {
    createGuardedLookup(policy)(host, {}, (err) => {
      if (err instanceof BlockedDestinationError) reject(err);
      else resolve();
    });
  });
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const STRIP_ON_CROSS_ORIGIN = new Set(["authorization", "cookie", "proxy-authorization"]);

function prepareBody(req: ExecuteHttpRequest): {
  body: Buffer | string | undefined;
  contentType?: string;
} {
  switch (req.body.kind) {
    case "none":
      return { body: undefined };
    case "text":
      return { body: req.body.content };
    case "base64":
      return { body: Buffer.from(req.body.data, "base64") };
    case "multipart": {
      const { buffer, contentType } = encodeMultipart(req.body);
      return { body: buffer, contentType };
    }
  }
}

function createDispatcher(
  req: ExecuteHttpRequest,
  opts: ExecutorOptions,
  onResolved: (a: string) => void,
): Dispatcher {
  const connect = {
    rejectUnauthorized: req.verifySsl,
    lookup: createGuardedLookup(opts.policy, onResolved),
    timeout: Math.min(req.timeoutMs, 30_000),
  };
  if (req.proxy) {
    const proxyUrl = new URL(req.proxy.url);
    assertUrlAllowed(proxyUrl, opts.policy);
    const token =
      req.proxy.username !== undefined
        ? `Basic ${Buffer.from(`${req.proxy.username}:${req.proxy.password ?? ""}`).toString("base64")}`
        : undefined;
    return new ProxyAgent({
      uri: proxyUrl.toString(),
      ...(token ? { token } : {}),
      requestTls: { rejectUnauthorized: req.verifySsl },
      proxyTls: { rejectUnauthorized: req.verifySsl },
      connect,
    });
  }
  return new Agent({ connect, allowH2: false, keepAliveTimeout: 1000, pipelining: 0 });
}

/**
 * Executes one HTTP request (following redirects manually so that every hop is validated
 * against the SSRF policy). Never throws: failures are returned as ExecutionFailure.
 */
export async function executeHttp(
  req: ExecuteHttpRequest,
  opts: ExecutorOptions,
  clientSignal: AbortSignal,
): Promise<ExecutionResult> {
  const started = performance.now();
  const redirects: RedirectHop[] = [];
  const timeoutController = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, req.timeoutMs);
  const signal = AbortSignal.any([clientSignal, timeoutController.signal]);

  let remoteAddress: string | null = null;
  let dispatcher: Dispatcher | undefined;
  let jar: CookieRecord[] = [...req.cookies];
  const setCookies: CookieRecord[] = [];
  let ttfbMs: number | null = null;

  try {
    let url: URL;
    try {
      url = new URL(req.url);
    } catch {
      return fail("INVALID_URL", `Invalid URL: ${req.url}`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return fail("UNSUPPORTED_SCHEME", `Unsupported protocol ${url.protocol}`);
    }

    dispatcher = createDispatcher(req, opts, (a) => (remoteAddress = a));
    let method: string = req.method;
    let headers = req.headers.map(([k, v]) => [k, v] as [string, string]);
    let { body, contentType } = prepareBody(req);
    if (contentType)
      headers = [
        ...headers.filter(([k]) => k.toLowerCase() !== "content-type"),
        ["Content-Type", contentType],
      ];
    const userSetCookieHeader = headers.some(([k]) => k.toLowerCase() === "cookie");
    const visited = new Set<string>();

    for (let hop = 0; ; hop++) {
      assertUrlAllowed(url, opts.policy);
      if (req.proxy) await assertProxiedTargetAllowed(url, opts.policy);

      const hopHeaders = [...headers];
      if (!userSetCookieHeader) {
        const cookie = cookieHeaderFor(url, jar);
        if (cookie) hopHeaders.push(["Cookie", cookie]);
      }

      const hopStart = performance.now();
      const res = await request(url, {
        method: method as Dispatcher.HttpMethod,
        headers: hopHeaders.flat(),
        body,
        dispatcher,
        signal,
        headersTimeout: req.timeoutMs,
        bodyTimeout: req.timeoutMs,
      });
      ttfbMs = Math.round(performance.now() - hopStart);

      const rawSetCookie = res.headers["set-cookie"];
      const setCookieList =
        rawSetCookie === undefined
          ? []
          : Array.isArray(rawSetCookie)
            ? rawSetCookie
            : [rawSetCookie];
      const parsed = setCookieList
        .map((h) => parseSetCookie(h, url))
        .filter((c): c is CookieRecord => c !== null);
      if (parsed.length) {
        jar = mergeCookies(jar, parsed);
        setCookies.push(...parsed);
      }

      const location = res.headers.location;
      if (
        req.followRedirects &&
        REDIRECT_STATUSES.has(res.statusCode) &&
        typeof location === "string"
      ) {
        await res.body.dump().catch(() => undefined);
        redirects.push({ url: url.toString(), status: res.statusCode });
        if (redirects.length > req.maxRedirects) {
          return fail("TOO_MANY_REDIRECTS", `Stopped after ${req.maxRedirects} redirects`);
        }
        let next: URL;
        try {
          next = new URL(location, url);
        } catch {
          return fail("INVALID_URL", `Invalid redirect location: ${location}`);
        }
        const key = `${method} ${next.toString()}`;
        if (visited.has(key))
          return fail("TOO_MANY_REDIRECTS", `Redirect loop detected at ${next.toString()}`);
        visited.add(`${method} ${url.toString()}`);

        if (
          res.statusCode === 303 ||
          ((res.statusCode === 301 || res.statusCode === 302) && method === "POST")
        ) {
          if (method !== "HEAD") method = "GET";
          body = undefined;
          headers = headers.filter(
            ([k]) => !["content-type", "content-length"].includes(k.toLowerCase()),
          );
        }
        if (next.origin !== url.origin) {
          headers = headers.filter(([k]) => !STRIP_ON_CROSS_ORIGIN.has(k.toLowerCase()));
        }
        url = next;
        continue;
      }

      // Read body with a hard size cap.
      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;
      for await (const chunk of res.body) {
        const buf = chunk as Buffer;
        size += buf.length;
        if (size > opts.maxResponseBytes) {
          const keep = opts.maxResponseBytes - (size - buf.length);
          if (keep > 0) chunks.push(buf.subarray(0, keep));
          truncated = true;
          res.body.destroy();
          break;
        }
        chunks.push(buf);
      }
      const buffer = Buffer.concat(chunks);

      const headerTuples: [string, string][] = [];
      for (const [k, v] of Object.entries(res.headers)) {
        if (v === undefined) continue;
        for (const item of Array.isArray(v) ? v : [v]) headerTuples.push([k, String(item)]);
      }
      const ct = res.headers["content-type"];
      return {
        ok: true,
        status: res.statusCode,
        statusText: statusText(res.statusCode),
        headers: headerTuples,
        bodyBase64: buffer.toString("base64"),
        size,
        truncated,
        contentType: typeof ct === "string" ? ct : null,
        finalUrl: url.toString(),
        redirects,
        remoteAddress,
        timings: { ttfbMs, totalMs: Math.round(performance.now() - started) },
        setCookies,
        sentRequest: { method, url: url.toString(), headers: hopHeaders },
      };
    }
  } catch (err) {
    const c = classifyError(err, { timedOut, cancelled: clientSignal.aborted });
    return fail(c.code, c.message);
  } finally {
    clearTimeout(timer);
    void dispatcher?.destroy().catch(() => undefined);
  }

  function fail(code: ExecutionErrorCode, message: string): ExecutionResult {
    return {
      ok: false,
      error: { code, message },
      timings: { ttfbMs, totalMs: Math.round(performance.now() - started) },
      redirects,
    };
  }
}

const STATUS_TEXT: Record<number, string> = {
  100: "Continue",
  101: "Switching Protocols",
  200: "OK",
  201: "Created",
  202: "Accepted",
  203: "Non-Authoritative Information",
  204: "No Content",
  205: "Reset Content",
  206: "Partial Content",
  300: "Multiple Choices",
  301: "Moved Permanently",
  302: "Found",
  303: "See Other",
  304: "Not Modified",
  307: "Temporary Redirect",
  308: "Permanent Redirect",
  400: "Bad Request",
  401: "Unauthorized",
  402: "Payment Required",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  406: "Not Acceptable",
  407: "Proxy Authentication Required",
  408: "Request Timeout",
  409: "Conflict",
  410: "Gone",
  411: "Length Required",
  412: "Precondition Failed",
  413: "Content Too Large",
  414: "URI Too Long",
  415: "Unsupported Media Type",
  416: "Range Not Satisfiable",
  417: "Expectation Failed",
  418: "I'm a Teapot",
  422: "Unprocessable Content",
  425: "Too Early",
  426: "Upgrade Required",
  428: "Precondition Required",
  429: "Too Many Requests",
  431: "Request Header Fields Too Large",
  451: "Unavailable For Legal Reasons",
  500: "Internal Server Error",
  501: "Not Implemented",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
  505: "HTTP Version Not Supported",
};

export function statusText(code: number): string {
  return STATUS_TEXT[code] ?? "";
}
