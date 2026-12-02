import { z } from "zod";
import { httpMethodSchema } from "./schema";

/**
 * Contract between apps/web and apps/execution. The web app sends a fully resolved request
 * (variables interpolated, auth applied); the executor never sees unresolved templates or
 * stored secrets beyond what this one request needs.
 */

export const headerTupleSchema = z.tuple([z.string().max(8192), z.string().max(65536)]);

export const executionBodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("text"), content: z.string() }),
  z.object({ kind: z.literal("base64"), data: z.string() }),
  z.object({
    kind: z.literal("multipart"),
    parts: z
      .array(
        z.object({
          name: z.string().max(8192),
          value: z.string().optional(),
          fileBase64: z.string().optional(),
          fileName: z.string().max(255).optional(),
          contentType: z.string().max(255).optional(),
        }),
      )
      .max(200),
  }),
]);
export type ExecutionBody = z.infer<typeof executionBodySchema>;

export const cookieTupleSchema = z.object({
  name: z.string(),
  value: z.string(),
  domain: z.string(),
  path: z.string(),
  expiresAt: z.string().nullable(),
  secure: z.boolean(),
  httpOnly: z.boolean(),
  sameSite: z.enum(["Strict", "Lax", "None"]).nullable(),
  hostOnly: z.boolean(),
});
export type CookieRecord = z.infer<typeof cookieTupleSchema>;

export const proxyConfigSchema = z.object({
  url: z.string().url().max(2048),
  username: z.string().max(1024).optional(),
  password: z.string().max(1024).optional(),
});
export type ProxyConfig = z.infer<typeof proxyConfigSchema>;

export const executeHttpRequestSchema = z.object({
  method: httpMethodSchema,
  url: z.string().max(16384),
  headers: z.array(headerTupleSchema).max(500),
  body: executionBodySchema,
  timeoutMs: z.number().int().min(100).max(300_000),
  followRedirects: z.boolean(),
  maxRedirects: z.number().int().min(0).max(20),
  verifySsl: z.boolean(),
  /** Cookies from the caller's jar for this workspace; the executor applies matching ones. */
  cookies: z.array(cookieTupleSchema).max(2000).default([]),
  proxy: proxyConfigSchema.nullable().default(null),
});
export type ExecuteHttpRequest = z.infer<typeof executeHttpRequestSchema>;

export const EXECUTION_ERROR_CODES = [
  "INVALID_URL",
  "UNSUPPORTED_SCHEME",
  "BLOCKED_DESTINATION",
  "DNS_FAILURE",
  "CONNECTION_FAILED",
  "TLS_ERROR",
  "TIMEOUT",
  "CANCELLED",
  "TOO_MANY_REDIRECTS",
  "RATE_LIMITED",
  "REQUEST_TOO_LARGE",
  "INTERNAL",
] as const;
export type ExecutionErrorCode = (typeof EXECUTION_ERROR_CODES)[number];

export interface ExecutionTimings {
  /** Time until response headers arrived (last hop). */
  ttfbMs: number | null;
  totalMs: number;
}

export interface RedirectHop {
  url: string;
  status: number;
}

export interface ExecutionSuccess {
  ok: true;
  status: number;
  statusText: string;
  headers: [string, string][];
  /** Response body, base64 encoded (binary-safe). */
  bodyBase64: string;
  /** Bytes received (before truncation). */
  size: number;
  truncated: boolean;
  contentType: string | null;
  finalUrl: string;
  redirects: RedirectHop[];
  remoteAddress: string | null;
  timings: ExecutionTimings;
  /** Cookies set by the response(s), for the caller to persist. */
  setCookies: CookieRecord[];
  /** Request as actually sent on the final hop (for display; sensitive values masked by web). */
  sentRequest: { method: string; url: string; headers: [string, string][] };
}

export interface ExecutionFailure {
  ok: false;
  error: { code: ExecutionErrorCode; message: string };
  timings: ExecutionTimings;
  redirects: RedirectHop[];
}

export type ExecutionResult = ExecutionSuccess | ExecutionFailure;
