import type { ExecuteHttpRequest, ExecutionBody } from "./execution";
import { finalizeUrl } from "./url";
import type { RequestAuth, RequestDraft } from "./schema";

export const USER_AGENT = "POST_WOMAN/0.1";

const RAW_CONTENT_TYPES = {
  json: "application/json",
  text: "text/plain",
  javascript: "application/javascript",
  html: "text/html",
  xml: "application/xml",
} as const;

export interface AutoHeader {
  key: string;
  value: string;
  /** Why the header exists; shown in the UI next to auto-generated headers. */
  source: "default" | "body" | "auth";
  /** True when the value is a credential and must be masked in the UI. */
  sensitive?: boolean;
}

/** Identity resolver for contexts without variables. */
export const noResolve = (s: string) => s;

function base64Utf8(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function hasHeader(headers: { key: string }[], name: string): boolean {
  const n = name.toLowerCase();
  return headers.some((h) => h.key.trim().toLowerCase() === n);
}

/**
 * Headers POST_WOMAN adds automatically. Manually configured headers with the same name win;
 * those auto headers are reported as overridden (omitted here).
 */
export function computeAutoHeaders(
  draft: RequestDraft,
  auth: RequestAuth,
  resolve: (s: string) => string = noResolve,
): AutoHeader[] {
  const manual = draft.headers.filter((h) => h.enabled && h.key.trim() !== "");
  const out: AutoHeader[] = [];
  const add = (h: AutoHeader) => {
    if (!hasHeader(manual, h.key) && !hasHeader(out, h.key)) out.push(h);
  };

  add({ key: "User-Agent", value: USER_AGENT, source: "default" });
  add({ key: "Accept", value: "*/*", source: "default" });

  const body = draft.body;
  if (body.mode === "raw")
    add({ key: "Content-Type", value: RAW_CONTENT_TYPES[body.language], source: "body" });
  if (body.mode === "urlencoded")
    add({ key: "Content-Type", value: "application/x-www-form-urlencoded", source: "body" });
  if (body.mode === "multipart")
    add({
      key: "Content-Type",
      value: "multipart/form-data; boundary=<generated>",
      source: "body",
    });
  if (body.mode === "binary" && body.file) {
    add({
      key: "Content-Type",
      value: body.file.contentType || "application/octet-stream",
      source: "body",
    });
  }

  switch (auth.type) {
    case "bearer":
      add({
        key: "Authorization",
        value: `Bearer ${resolve(auth.token)}`,
        source: "auth",
        sensitive: true,
      });
      break;
    case "basic":
      add({
        key: "Authorization",
        value: `Basic ${base64Utf8(`${resolve(auth.username)}:${resolve(auth.password)}`)}`,
        source: "auth",
        sensitive: true,
      });
      break;
    case "apikey":
      if (auth.in === "header" && auth.key.trim() !== "") {
        add({
          key: resolve(auth.key),
          value: resolve(auth.value),
          source: "auth",
          sensitive: true,
        });
      }
      break;
    case "custom":
      for (const h of auth.headers) {
        if (h.enabled && h.key.trim() !== "") {
          add({ key: resolve(h.key), value: resolve(h.value), source: "auth", sensitive: true });
        }
      }
      break;
    default:
      break;
  }
  return out;
}

export type BuildResult = { ok: true; request: ExecuteHttpRequest } | { ok: false; error: string };

/**
 * Builds the executor payload from a draft. `auth` is the effective auth (inheritance
 * already resolved by the caller; "inherit" with no parent behaves like "none").
 */
export function buildExecution(
  draft: RequestDraft,
  auth: RequestAuth,
  resolve: (s: string) => string = noResolve,
): BuildResult {
  const extraQuery =
    auth.type === "apikey" && auth.in === "query" && auth.key.trim() !== ""
      ? [{ key: resolve(auth.key), value: resolve(auth.value) }]
      : [];
  const url = finalizeUrl(resolve(draft.url), extraQuery);
  if (!url.ok) return { ok: false, error: url.error };

  const headers: [string, string][] = [];
  for (const h of draft.headers) {
    if (!h.enabled || h.key.trim() === "") continue;
    const name = resolve(h.key).trim();
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) {
      return { ok: false, error: `Invalid header name "${name}"` };
    }
    const value = resolve(h.value);
    if (/[\r\n\0]/.test(value))
      return { ok: false, error: `Header "${name}" contains a line break` };
    headers.push([name, value]);
  }
  for (const h of computeAutoHeaders(draft, auth, resolve)) {
    if (draft.body.mode === "multipart" && h.key === "Content-Type") continue; // executor sets boundary
    if (/[\r\n\0]/.test(h.value))
      return { ok: false, error: `Header "${h.key}" contains a line break` };
    headers.push([h.key, h.value]);
  }

  let body: ExecutionBody = { kind: "none" };
  const b = draft.body;
  if (draft.method === "GET" || draft.method === "HEAD") {
    // Bodies on GET/HEAD are allowed by HTTP but widely unsupported; keep only if non-empty raw.
    if (b.mode === "raw" && b.content !== "") body = { kind: "text", content: resolve(b.content) };
  } else if (b.mode === "raw") {
    body = { kind: "text", content: resolve(b.content) };
  } else if (b.mode === "urlencoded") {
    const params = new URLSearchParams();
    for (const f of b.fields)
      if (f.enabled && f.key !== "") params.append(resolve(f.key), resolve(f.value));
    body = { kind: "text", content: params.toString() };
  } else if (b.mode === "multipart") {
    const parts = [];
    for (const f of b.fields) {
      if (!f.enabled || f.key === "") continue;
      if (f.type === "file") {
        if (!f.file?.base64) return { ok: false, error: `Select a file for form field "${f.key}"` };
        parts.push({
          name: resolve(f.key),
          fileBase64: f.file.base64,
          fileName: f.file.name,
          contentType: f.file.contentType || "application/octet-stream",
        });
      } else {
        parts.push({ name: resolve(f.key), value: resolve(f.value) });
      }
    }
    body = { kind: "multipart", parts };
  } else if (b.mode === "binary") {
    if (!b.file?.base64) return { ok: false, error: "Select a file for the binary body" };
    body = { kind: "base64", data: b.file.base64 };
  }

  return {
    ok: true,
    request: {
      method: draft.method,
      url: url.url,
      headers,
      body,
      timeoutMs: draft.settings.timeoutMs,
      followRedirects: draft.settings.followRedirects,
      maxRedirects: draft.settings.maxRedirects,
      verifySsl: draft.settings.verifySsl,
      cookies: [],
      proxy: null,
    },
  };
}
