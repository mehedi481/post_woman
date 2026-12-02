import { z } from "zod";

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
export const httpMethodSchema = z.enum(HTTP_METHODS);
export type HttpMethod = z.infer<typeof httpMethodSchema>;

/** A generic enable-able key/value row used for params, headers and form fields. */
export const keyValueSchema = z.object({
  id: z.string().max(64),
  key: z.string().max(8192),
  value: z.string().max(1024 * 1024),
  enabled: z.boolean(),
  description: z.string().max(1000).optional(),
});
export type KeyValue = z.infer<typeof keyValueSchema>;

export const RAW_LANGUAGES = ["json", "text", "javascript", "html", "xml"] as const;
export type RawLanguage = (typeof RAW_LANGUAGES)[number];

export const multipartFieldSchema = z.object({
  id: z.string().max(64),
  key: z.string().max(8192),
  enabled: z.boolean(),
  type: z.enum(["text", "file"]),
  /** Text value, or empty for files. */
  value: z.string().max(1024 * 1024),
  /** File parts carry their content transiently (base64); it is never persisted. */
  file: z
    .object({
      name: z.string().max(255),
      contentType: z.string().max(255),
      size: z.number().int().nonnegative(),
      base64: z.string().optional(),
    })
    .nullable()
    .optional(),
});
export type MultipartField = z.infer<typeof multipartFieldSchema>;

export const requestBodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("none") }),
  z.object({
    mode: z.literal("raw"),
    language: z.enum(RAW_LANGUAGES),
    content: z.string().max(10 * 1024 * 1024),
  }),
  z.object({ mode: z.literal("urlencoded"), fields: z.array(keyValueSchema).max(500) }),
  z.object({ mode: z.literal("multipart"), fields: z.array(multipartFieldSchema).max(200) }),
  z.object({
    mode: z.literal("binary"),
    file: z
      .object({
        name: z.string().max(255),
        contentType: z.string().max(255),
        size: z.number().int().nonnegative(),
        base64: z.string().optional(),
      })
      .nullable(),
  }),
]);
export type RequestBody = z.infer<typeof requestBodySchema>;

export const requestAuthSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("inherit") }),
  z.object({ type: z.literal("none") }),
  z.object({ type: z.literal("bearer"), token: z.string().max(16384) }),
  z.object({
    type: z.literal("basic"),
    username: z.string().max(1024),
    password: z.string().max(1024),
  }),
  z.object({
    type: z.literal("apikey"),
    key: z.string().max(1024),
    value: z.string().max(16384),
    in: z.enum(["header", "query"]),
  }),
  z.object({ type: z.literal("custom"), headers: z.array(keyValueSchema).max(50) }),
]);
export type RequestAuth = z.infer<typeof requestAuthSchema>;

export const MAX_TIMEOUT_MS = 300_000;
export const DEFAULT_TIMEOUT_MS = 30_000;

export const requestSettingsSchema = z.object({
  timeoutMs: z.number().int().min(100).max(MAX_TIMEOUT_MS).default(DEFAULT_TIMEOUT_MS),
  followRedirects: z.boolean().default(true),
  maxRedirects: z.number().int().min(0).max(20).default(10),
  verifySsl: z.boolean().default(true),
});
export type RequestSettings = z.infer<typeof requestSettingsSchema>;

export const requestScriptsSchema = z.object({
  preRequest: z.string().max(100_000).default(""),
  test: z.string().max(100_000).default(""),
});
export type RequestScripts = z.infer<typeof requestScriptsSchema>;

/** The editable configuration of one HTTP request. */
export const requestDraftSchema = z.object({
  method: httpMethodSchema,
  url: z.string().max(16384),
  params: z.array(keyValueSchema).max(500),
  headers: z.array(keyValueSchema).max(500),
  body: requestBodySchema,
  auth: requestAuthSchema,
  settings: requestSettingsSchema,
  scripts: requestScriptsSchema.default({ preRequest: "", test: "" }),
});
export type RequestDraft = z.infer<typeof requestDraftSchema>;

export function emptyRequestDraft(): RequestDraft {
  return {
    method: "GET",
    url: "",
    params: [],
    headers: [],
    body: { mode: "none" },
    auth: { type: "inherit" },
    settings: {
      timeoutMs: DEFAULT_TIMEOUT_MS,
      followRedirects: true,
      maxRedirects: 10,
      verifySsl: true,
    },
    scripts: { preRequest: "", test: "" },
  };
}
