import { describe, expect, it } from "vitest";
import { buildExecution, computeAutoHeaders } from "./build";
import { emptyRequestDraft, type RequestDraft } from "./schema";
import { buildUrlFromParams, finalizeUrl, parseQuery, splitUrl, syncParamsFromUrl } from "./url";

let n = 0;
const id = () => `id${n++}`;

describe("url helpers", () => {
  it("splits templates without parsing variables", () => {
    expect(splitUrl("{{base}}/u?a=1&b={{x}}#frag")).toEqual({
      base: "{{base}}/u",
      query: "a=1&b={{x}}",
      hash: "frag",
    });
    expect(parseQuery("a=1&flag&b=")).toEqual([
      { key: "a", value: "1" },
      { key: "flag", value: "" },
      { key: "b", value: "" },
    ]);
  });

  it("syncs params from URL, keeping disabled params", () => {
    const current = [
      { id: "p1", key: "a", value: "0", enabled: true },
      { id: "p2", key: "off", value: "x", enabled: false },
    ];
    const next = syncParamsFromUrl("http://h/?a=1&b=2", current, id);
    expect(next.map((p) => [p.key, p.value, p.enabled])).toEqual([
      ["a", "1", true],
      ["b", "2", true],
      ["off", "x", false],
    ]);
    expect(next[0]!.id).toBe("p1");
  });

  it("rebuilds URL from enabled params only", () => {
    const url = buildUrlFromParams("{{base}}/users?old=1#top", [
      { id: "1", key: "page", value: "1", enabled: true },
      { id: "2", key: "limit", value: "20", enabled: false },
      { id: "3", key: "q", value: "{{term}}", enabled: true },
    ]);
    expect(url).toBe("{{base}}/users?page=1&q={{term}}#top");
  });

  it("finalizes and encodes URLs, rejecting bad schemes", () => {
    expect(finalizeUrl("example.com/a b?q=x y&e=é")).toEqual({
      ok: true,
      url: "http://example.com/a%20b?q=x%20y&e=%C3%A9",
    });
    expect(finalizeUrl("https://h/?q=already%20enc")).toEqual({
      ok: true,
      url: "https://h/?q=already%20enc",
    });
    expect(finalizeUrl("https://h/p", [{ key: "api key", value: "a&b" }])).toEqual({
      ok: true,
      url: "https://h/p?api%20key=a%26b",
    });
    expect(finalizeUrl("ftp://h/x").ok).toBe(false);
    expect(finalizeUrl("file:///etc/passwd").ok).toBe(false);
    expect(finalizeUrl("").ok).toBe(false);
    expect(finalizeUrl("http://").ok).toBe(false);
  });
});

function draft(over: Partial<RequestDraft>): RequestDraft {
  return { ...emptyRequestDraft(), url: "https://api.test/x", ...over };
}

describe("buildExecution", () => {
  it("applies bearer auth and JSON content type", () => {
    const r = buildExecution(
      draft({ method: "POST", body: { mode: "raw", language: "json", content: '{"a":1}' } }),
      { type: "bearer", token: "T0K" },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const h = Object.fromEntries(r.request.headers);
    expect(h["Authorization"]).toBe("Bearer T0K");
    expect(h["Content-Type"]).toBe("application/json");
    expect(r.request.body).toEqual({ kind: "text", content: '{"a":1}' });
  });

  it("encodes basic auth as UTF-8 base64", () => {
    const r = buildExecution(draft({}), { type: "basic", username: "üser", password: "p:w" });
    if (!r.ok) throw new Error(r.error);
    expect(Object.fromEntries(r.request.headers)["Authorization"]).toBe(
      `Basic ${Buffer.from("üser:p:w", "utf8").toString("base64")}`,
    );
  });

  it("puts query API keys into the URL and header API keys into headers", () => {
    const q = buildExecution(draft({}), {
      type: "apikey",
      key: "api_key",
      value: "s3",
      in: "query",
    });
    if (!q.ok) throw new Error(q.error);
    expect(q.request.url).toBe("https://api.test/x?api_key=s3");
    const h = buildExecution(draft({}), {
      type: "apikey",
      key: "X-Key",
      value: "s3",
      in: "header",
    });
    if (!h.ok) throw new Error(h.error);
    expect(Object.fromEntries(h.request.headers)["X-Key"]).toBe("s3");
  });

  it("lets manual headers override auto headers", () => {
    const d = draft({ headers: [{ id: "1", key: "user-agent", value: "mine", enabled: true }] });
    const auto = computeAutoHeaders(d, { type: "none" });
    expect(auto.find((a) => a.key === "User-Agent")).toBeUndefined();
    const r = buildExecution(d, { type: "none" });
    if (!r.ok) throw new Error(r.error);
    expect(r.request.headers.filter(([k]) => k.toLowerCase() === "user-agent")).toEqual([
      ["user-agent", "mine"],
    ]);
  });

  it("rejects header injection and invalid names", () => {
    expect(
      buildExecution(
        draft({ headers: [{ id: "1", key: "X", value: "a\r\nEvil: 1", enabled: true }] }),
        { type: "none" },
      ).ok,
    ).toBe(false);
    expect(
      buildExecution(
        draft({ headers: [{ id: "1", key: "Bad Name", value: "a", enabled: true }] }),
        { type: "none" },
      ).ok,
    ).toBe(false);
  });

  it("serializes urlencoded bodies and requires files for multipart", () => {
    const r = buildExecution(
      draft({
        method: "POST",
        body: {
          mode: "urlencoded",
          fields: [
            { id: "1", key: "a b", value: "c&d", enabled: true },
            { id: "2", key: "x", value: "y", enabled: false },
          ],
        },
      }),
      { type: "none" },
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.request.body).toEqual({ kind: "text", content: "a+b=c%26d" });
    const m = buildExecution(
      draft({
        method: "POST",
        body: {
          mode: "multipart",
          fields: [{ id: "1", key: "f", value: "", enabled: true, type: "file", file: null }],
        },
      }),
      { type: "none" },
    );
    expect(m.ok).toBe(false);
  });

  it("applies the resolver to url, headers and body", () => {
    const vars: Record<string, string> = { host: "api.test", tok: "abc" };
    const resolve = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? "");
    const r = buildExecution(
      draft({
        url: "https://{{host}}/v1",
        headers: [{ id: "1", key: "X-T", value: "{{tok}}", enabled: true }],
      }),
      { type: "none" },
      resolve,
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.request.url).toBe("https://api.test/v1");
    expect(Object.fromEntries(r.request.headers)["X-T"]).toBe("abc");
  });
});
