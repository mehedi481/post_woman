import { z } from "zod";
import {
  emptyRequestDraft,
  HTTP_METHODS,
  type HttpMethod,
  type KeyValue,
  type MultipartField,
  type RequestAuth,
  type RequestDraft,
} from "../http/schema";
import { syncParamsFromUrl } from "../http/url";
import type { NativeCollection, NativeItem } from "./native";

/**
 * Postman Collection v2.0 / v2.1 ⇄ POST_WOMAN native format.
 * Unsupported features are reported as warnings instead of being silently dropped.
 */

export const POSTMAN_SCHEMA_V21 =
  "https://schema.getpostman.com/json/collection/v2.1.0/collection.json";

const kvItem = z
  .object({
    key: z.string().optional(),
    value: z.unknown().optional(),
    disabled: z.boolean().optional(),
    description: z.unknown().optional(),
    type: z.string().optional(),
    src: z.unknown().optional(),
    contentType: z.string().optional(),
  })
  .passthrough();
const authSchema = z.object({ type: z.string() }).passthrough();
const eventSchema = z
  .object({
    listen: z.string(),
    script: z
      .object({ exec: z.union([z.array(z.string()), z.string()]).optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();
const urlSchema = z.union([
  z.string(),
  z
    .object({
      raw: z.string().optional(),
      protocol: z.string().optional(),
      host: z.union([z.array(z.string()), z.string()]).optional(),
      port: z.string().optional(),
      path: z.union([z.array(z.unknown()), z.string()]).optional(),
      query: z.array(kvItem).optional(),
    })
    .passthrough(),
]);
const requestSchema = z.union([
  z.string(),
  z
    .object({
      method: z.string().optional(),
      header: z.union([z.array(kvItem), z.string()]).optional(),
      url: urlSchema.optional(),
      body: z
        .object({
          mode: z.string().optional(),
          raw: z.string().optional(),
          urlencoded: z.array(kvItem).optional(),
          formdata: z.array(kvItem).optional(),
          file: z.unknown().optional(),
          graphql: z.unknown().optional(),
          options: z.unknown().optional(),
          disabled: z.boolean().optional(),
        })
        .passthrough()
        .nullable()
        .optional(),
      auth: authSchema.nullable().optional(),
      description: z.unknown().optional(),
    })
    .passthrough(),
]);

type PostmanItem = {
  name?: string;
  item?: PostmanItem[];
  request?: z.infer<typeof requestSchema>;
  auth?: z.infer<typeof authSchema> | null;
  event?: z.infer<typeof eventSchema>[];
};
const itemSchema: z.ZodType<PostmanItem> = z.lazy(() =>
  z
    .object({
      name: z.string().optional(),
      item: z.array(itemSchema).optional(),
      request: requestSchema.optional(),
      auth: authSchema.nullable().optional(),
      event: z.array(eventSchema).optional(),
    })
    .passthrough(),
) as z.ZodType<PostmanItem>;

export const postmanCollectionSchema = z
  .object({
    info: z
      .object({
        name: z.string(),
        schema: z.string().optional(),
        description: z.unknown().optional(),
      })
      .passthrough(),
    item: z.array(itemSchema),
    auth: authSchema.nullable().optional(),
    event: z.array(eventSchema).optional(),
    variable: z.array(kvItem).optional(),
  })
  .passthrough();
export type PostmanCollection = z.infer<typeof postmanCollectionSchema>;

export function isPostmanCollection(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const info = (data as { info?: { schema?: unknown } }).info;
  return (
    typeof info?.schema === "string" &&
    /schema\.getpostman\.com\/json\/collection\/v2\.[01]/.test(info.schema)
  );
}

let counter = 0;
const nid = () => `pm${Date.now().toString(36)}${(counter++).toString(36)}`;
const str = (v: unknown) =>
  v === undefined || v === null
    ? ""
    : typeof v === "string"
      ? v
      : typeof v === "number" || typeof v === "boolean"
        ? String(v)
        : JSON.stringify(v);
const desc = (v: unknown) =>
  typeof v === "string"
    ? v
    : v && typeof v === "object" && typeof (v as { content?: unknown }).content === "string"
      ? (v as { content: string }).content
      : undefined;

/** Postman auth parameters come as [{key,value}] (v2.1) or {key: value} (v2.0). */
function authParams(auth: Record<string, unknown>, type: string): Record<string, string> {
  const raw = auth[type];
  if (Array.isArray(raw))
    return Object.fromEntries(
      raw.map((p) => [str((p as { key?: unknown }).key), str((p as { value?: unknown }).value)]),
    );
  if (raw && typeof raw === "object")
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, str(v)]));
  return {};
}

function convertAuth(
  auth: z.infer<typeof authSchema> | null | undefined,
  where: string,
  warnings: string[],
): RequestAuth | undefined {
  if (auth === undefined) return undefined;
  if (auth === null) return { type: "inherit" };
  const a = auth as Record<string, unknown>;
  switch (auth.type) {
    case "noauth":
      return { type: "none" };
    case "bearer":
      return { type: "bearer", token: authParams(a, "bearer").token ?? "" };
    case "basic": {
      const p = authParams(a, "basic");
      return { type: "basic", username: p.username ?? "", password: p.password ?? "" };
    }
    case "apikey": {
      const p = authParams(a, "apikey");
      return {
        type: "apikey",
        key: p.key ?? "",
        value: p.value ?? "",
        in: p.in === "query" ? "query" : "header",
      };
    }
    default:
      warnings.push(
        `${where}: auth type "${auth.type}" is not supported and was replaced with "No auth"`,
      );
      return { type: "none" };
  }
}

function scriptsFrom(events: z.infer<typeof eventSchema>[] | undefined) {
  const out = { preRequest: "", test: "" };
  for (const e of events ?? []) {
    const exec = e.script?.exec;
    const code = Array.isArray(exec) ? exec.join("\n") : (exec ?? "");
    if (e.listen === "prerequest") out.preRequest = code;
    if (e.listen === "test") out.test = code;
  }
  return out;
}

function urlFrom(u: z.infer<typeof urlSchema> | undefined): string {
  if (u === undefined) return "";
  if (typeof u === "string") return u;
  if (u.raw) return u.raw;
  const host = Array.isArray(u.host) ? u.host.join(".") : (u.host ?? "");
  const path = Array.isArray(u.path) ? u.path.map(str).join("/") : (u.path ?? "");
  const query = (u.query ?? [])
    .filter((q) => !q.disabled)
    .map((q) => `${str(q.key)}=${str(q.value)}`)
    .join("&");
  return `${u.protocol ? `${u.protocol}://` : ""}${host}${u.port ? `:${u.port}` : ""}${path ? `/${path}` : ""}${query ? `?${query}` : ""}`;
}

function kvs(list: z.infer<typeof kvItem>[] | string | undefined): KeyValue[] {
  if (!Array.isArray(list)) return [];
  return list.map((h) => ({
    id: nid(),
    key: str(h.key),
    value: str(h.value),
    enabled: !h.disabled,
    ...(desc(h.description) ? { description: desc(h.description) } : {}),
  }));
}

function convertRequest(item: PostmanItem, path: string, warnings: string[]): RequestDraft {
  const draft = emptyRequestDraft();
  const r = item.request;
  if (typeof r === "string") {
    draft.url = r;
    draft.params = syncParamsFromUrl(r, [], nid);
    return draft;
  }
  if (!r) return draft;
  const method = (r.method ?? "GET").toUpperCase();
  if ((HTTP_METHODS as readonly string[]).includes(method)) draft.method = method as HttpMethod;
  else warnings.push(`${path}: method ${method} is not supported; using GET`);
  draft.url = urlFrom(r.url);
  draft.params = syncParamsFromUrl(draft.url, [], nid);
  if (typeof r.url === "object" && r.url.query) {
    // Keep disabled query params from structured URLs.
    for (const q of r.url.query)
      if (q.disabled)
        draft.params.push({ id: nid(), key: str(q.key), value: str(q.value), enabled: false });
  }
  draft.headers = kvs(r.header);
  const auth = convertAuth(r.auth, path, warnings);
  draft.auth = auth ?? { type: "inherit" };

  const b = r.body;
  if (b && !b.disabled) {
    switch (b.mode) {
      case "raw": {
        const lang = (
          (b.options as { raw?: { language?: string } } | undefined)?.raw?.language ?? ""
        ).toLowerCase();
        const language =
          lang === "json"
            ? "json"
            : lang === "xml"
              ? "xml"
              : lang === "html"
                ? "html"
                : lang === "javascript"
                  ? "javascript"
                  : "text";
        draft.body = { mode: "raw", language, content: b.raw ?? "" };
        break;
      }
      case "urlencoded":
        draft.body = { mode: "urlencoded", fields: kvs(b.urlencoded) };
        break;
      case "formdata": {
        const fields: MultipartField[] = (b.formdata ?? []).map((f) =>
          f.type === "file"
            ? {
                id: nid(),
                key: str(f.key),
                value: "",
                enabled: !f.disabled,
                type: "file",
                file: {
                  name:
                    str(Array.isArray(f.src) ? f.src[0] : f.src)
                      .split("/")
                      .pop() || "file",
                  contentType: f.contentType ?? "application/octet-stream",
                  size: 0,
                },
              }
            : {
                id: nid(),
                key: str(f.key),
                value: str(f.value),
                enabled: !f.disabled,
                type: "text",
                file: null,
              },
        );
        if (fields.some((f) => f.type === "file"))
          warnings.push(`${path}: file fields must be selected again before sending`);
        draft.body = { mode: "multipart", fields };
        break;
      }
      case "file":
        draft.body = { mode: "binary", file: null };
        warnings.push(`${path}: binary body file must be selected again before sending`);
        break;
      case "graphql": {
        const g = (b.graphql ?? {}) as { query?: string; variables?: string };
        let variables: unknown = {};
        try {
          variables = g.variables ? JSON.parse(g.variables) : {};
        } catch {
          variables = {};
        }
        draft.body = {
          mode: "raw",
          language: "json",
          content: JSON.stringify({ query: g.query ?? "", variables }, null, 2),
        };
        warnings.push(`${path}: GraphQL body converted to a raw JSON body`);
        break;
      }
      default:
        if (b.mode) warnings.push(`${path}: body mode "${b.mode}" is not supported`);
    }
  }
  draft.scripts = scriptsFrom(item.event);
  return draft;
}

function convertItems(items: PostmanItem[], parentPath: string, warnings: string[]): NativeItem[] {
  return items.map((it, i): NativeItem => {
    const name = (it.name ?? "").trim() || `Untitled ${i + 1}`;
    const path = parentPath ? `${parentPath} / ${name}` : name;
    if (it.item) {
      const auth = convertAuth(it.auth, path, warnings);
      return {
        type: "folder",
        name: name.slice(0, 200),
        ...(auth && auth.type !== "inherit" ? { auth } : {}),
        scripts: scriptsFrom(it.event),
        items: convertItems(it.item, path, warnings),
      };
    }
    return {
      type: "request",
      name: name.slice(0, 200),
      request: convertRequest(it, path, warnings),
    };
  });
}

export function postmanToNative(
  data: unknown,
): { ok: true; collection: NativeCollection; warnings: string[] } | { ok: false; error: string } {
  const parsed = postmanCollectionSchema.safeParse(data);
  if (!parsed.success)
    return {
      ok: false,
      error: `Invalid Postman collection: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`,
    };
  const pm = parsed.data;
  const warnings: string[] = [];
  const auth = convertAuth(pm.auth, "Collection", warnings);
  const scripts = scriptsFrom(pm.event);
  if (scripts.preRequest || scripts.test || JSON.stringify(pm.item).includes('"listen"')) {
    warnings.push(
      "Scripts were imported as-is. POST_WOMAN supports common pm.* APIs (variables, environment, test, expect, response); others will fail at run time.",
    );
  }
  const seen = new Set<string>();
  const variables = (pm.variable ?? [])
    .filter((v) => {
      const k = str(v.key);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((v) => ({
      key: str(v.key).slice(0, 255),
      value: str(v.value),
      isSecret: v.type === "secret",
      enabled: !v.disabled,
    }));
  return {
    ok: true,
    collection: {
      name: pm.info.name.slice(0, 200) || "Imported collection",
      ...(desc(pm.info.description)
        ? { description: desc(pm.info.description)!.slice(0, 10_000) }
        : {}),
      ...(auth && auth.type !== "inherit" ? { auth } : {}),
      scripts,
      variables,
      items: convertItems(pm.item, "", warnings),
    },
    warnings,
  };
}

// ── Export ─────────────────────────────────────────────────

function authToPostman(auth: RequestAuth | undefined): Record<string, unknown> | undefined {
  if (!auth || auth.type === "inherit") return undefined;
  switch (auth.type) {
    case "none":
      return { type: "noauth" };
    case "bearer":
      return { type: "bearer", bearer: [{ key: "token", value: auth.token, type: "string" }] };
    case "basic":
      return {
        type: "basic",
        basic: [
          { key: "username", value: auth.username, type: "string" },
          { key: "password", value: auth.password, type: "string" },
        ],
      };
    case "apikey":
      return {
        type: "apikey",
        apikey: [
          { key: "key", value: auth.key, type: "string" },
          { key: "value", value: auth.value, type: "string" },
          { key: "in", value: auth.in, type: "string" },
        ],
      };
    case "custom":
      // Postman has no equivalent; exported as headers on each request instead.
      return undefined;
  }
}

function eventsToPostman(s: { preRequest: string; test: string } | undefined) {
  const out: unknown[] = [];
  if (s?.preRequest)
    out.push({
      listen: "prerequest",
      script: { type: "text/javascript", exec: s.preRequest.split("\n") },
    });
  if (s?.test)
    out.push({ listen: "test", script: { type: "text/javascript", exec: s.test.split("\n") } });
  return out.length ? out : undefined;
}

function requestToPostman(d: RequestDraft) {
  const headers = d.headers.map((h) => ({
    key: h.key,
    value: h.value,
    ...(h.enabled ? {} : { disabled: true }),
    ...(h.description ? { description: h.description } : {}),
  }));
  if (d.auth.type === "custom")
    for (const h of d.auth.headers)
      headers.push({ key: h.key, value: h.value, ...(h.enabled ? {} : { disabled: true }) });
  let body: Record<string, unknown> | undefined;
  const b = d.body;
  if (b.mode === "raw")
    body = {
      mode: "raw",
      raw: b.content,
      options: { raw: { language: b.language === "javascript" ? "javascript" : b.language } },
    };
  if (b.mode === "urlencoded")
    body = {
      mode: "urlencoded",
      urlencoded: b.fields.map((f) => ({
        key: f.key,
        value: f.value,
        ...(f.enabled ? {} : { disabled: true }),
      })),
    };
  if (b.mode === "multipart")
    body = {
      mode: "formdata",
      formdata: b.fields.map((f) =>
        f.type === "file"
          ? { key: f.key, type: "file", src: f.file?.name ?? "" }
          : { key: f.key, value: f.value, type: "text" },
      ),
    };
  if (b.mode === "binary") body = { mode: "file", file: { src: b.file?.name ?? "" } };
  const auth = authToPostman(d.auth);
  return {
    method: d.method,
    header: headers,
    url: {
      raw: d.url,
      query: d.params.map((p) => ({
        key: p.key,
        value: p.value,
        ...(p.enabled ? {} : { disabled: true }),
      })),
    },
    ...(body ? { body } : {}),
    ...(auth ? { auth } : {}),
  };
}

function itemsToPostman(items: NativeItem[]): unknown[] {
  return items.map((it) =>
    it.type === "folder"
      ? {
          name: it.name,
          item: itemsToPostman(it.items),
          ...(authToPostman(it.auth) ? { auth: authToPostman(it.auth) } : {}),
          ...(eventsToPostman(it.scripts) ? { event: eventsToPostman(it.scripts) } : {}),
        }
      : {
          name: it.name,
          request: requestToPostman(it.request),
          ...(eventsToPostman(it.request.scripts)
            ? { event: eventsToPostman(it.request.scripts) }
            : {}),
        },
  );
}

export function nativeToPostman(c: NativeCollection): Record<string, unknown> {
  return {
    info: {
      name: c.name,
      ...(c.description ? { description: c.description } : {}),
      schema: POSTMAN_SCHEMA_V21,
    },
    item: itemsToPostman(c.items),
    ...(authToPostman(c.auth) ? { auth: authToPostman(c.auth) } : {}),
    ...(eventsToPostman(c.scripts) ? { event: eventsToPostman(c.scripts) } : {}),
    variable: c.variables.map((v) => ({
      key: v.key,
      value: v.value,
      ...(v.isSecret ? { type: "secret" } : {}),
      ...(v.enabled ? {} : { disabled: true }),
    })),
  };
}
