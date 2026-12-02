import { describe, expect, it } from "vitest";
import { isPostmanCollection, nativeToPostman, postmanToNative } from "./postman";

const sample = {
  info: {
    name: "Petstore",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  auth: { type: "bearer", bearer: [{ key: "token", value: "{{token}}" }] },
  variable: [
    { key: "base", value: "https://pet.test" },
    { key: "secret", value: "x", type: "secret" },
  ],
  event: [
    { listen: "test", script: { exec: ["pm.test('ok', () => pm.response.to.have.status(200));"] } },
  ],
  item: [
    {
      name: "Pets",
      auth: {
        type: "apikey",
        apikey: [
          { key: "key", value: "X-K" },
          { key: "value", value: "v" },
          { key: "in", value: "query" },
        ],
      },
      item: [
        {
          name: "List pets",
          request: {
            method: "GET",
            header: [
              { key: "Accept", value: "application/json" },
              { key: "X-Off", value: "1", disabled: true },
            ],
            url: {
              raw: "{{base}}/pets?limit=10",
              host: ["{{base}}"],
              path: ["pets"],
              query: [
                { key: "limit", value: "10" },
                { key: "page", value: "2", disabled: true },
              ],
            },
          },
        },
        {
          name: "Create pet",
          request: {
            method: "POST",
            url: "{{base}}/pets",
            body: { mode: "raw", raw: '{"name":"Rex"}', options: { raw: { language: "json" } } },
          },
          event: [{ listen: "prerequest", script: { exec: ["pm.variables.set('x', 1);"] } }],
        },
      ],
    },
    {
      name: "Upload",
      request: {
        method: "PUT",
        url: "{{base}}/up",
        body: {
          mode: "formdata",
          formdata: [
            { key: "f", type: "file", src: "/tmp/a.png" },
            { key: "n", value: "1", type: "text" },
          ],
        },
      },
    },
    {
      name: "Digest",
      request: { method: "GET", url: "{{base}}/d", auth: { type: "digest", digest: [] } },
    },
  ],
};

describe("Postman import", () => {
  it("detects and converts v2.1 collections", () => {
    expect(isPostmanCollection(sample)).toBe(true);
    expect(isPostmanCollection({ info: { name: "x" }, item: [] })).toBe(false);
    const r = postmanToNative(sample);
    if (!r.ok) throw new Error(r.error);
    const c = r.collection;
    expect(c.name).toBe("Petstore");
    expect(c.auth).toEqual({ type: "bearer", token: "{{token}}" });
    expect(c.variables).toEqual([
      { key: "base", value: "https://pet.test", isSecret: false, enabled: true },
      { key: "secret", value: "x", isSecret: true, enabled: true },
    ]);
    expect(c.scripts?.test).toContain("pm.test");
    const folder = c.items[0]!;
    expect(folder).toMatchObject({
      type: "folder",
      name: "Pets",
      auth: { type: "apikey", key: "X-K", value: "v", in: "query" },
    });
    if (folder.type !== "folder") return;
    const list = folder.items[0]!;
    if (list.type !== "request") throw new Error("expected request");
    expect(list.request.url).toBe("{{base}}/pets?limit=10");
    expect(list.request.params.map((p) => [p.key, p.enabled])).toEqual([
      ["limit", true],
      ["page", false],
    ]);
    expect(list.request.headers.map((h) => [h.key, h.enabled])).toEqual([
      ["Accept", true],
      ["X-Off", false],
    ]);
    expect(list.request.auth).toEqual({ type: "inherit" });
    const create = folder.items[1]!;
    if (create.type !== "request") throw new Error("expected request");
    expect(create.request.body).toEqual({
      mode: "raw",
      language: "json",
      content: '{"name":"Rex"}',
    });
    expect(create.request.scripts.preRequest).toBe("pm.variables.set('x', 1);");
    expect(r.warnings.some((w) => w.includes("file fields"))).toBe(true);
    expect(r.warnings.some((w) => w.includes('"digest" is not supported'))).toBe(true);
  });

  it("accepts v2.0 auth objects and rejects invalid documents", () => {
    const v20 = {
      info: {
        name: "Old",
        schema: "https://schema.getpostman.com/json/collection/v2.0.0/collection.json",
      },
      item: [
        {
          name: "r",
          request: {
            url: "https://x.test",
            method: "GET",
            auth: { type: "basic", basic: { username: "u", password: "p" } },
          },
        },
      ],
    };
    const r = postmanToNative(v20);
    if (!r.ok) throw new Error(r.error);
    expect(r.collection.items[0]).toMatchObject({
      request: { auth: { type: "basic", username: "u", password: "p" } },
    });
    expect(postmanToNative({ info: {}, item: "nope" }).ok).toBe(false);
  });

  it("round-trips through Postman export", () => {
    const r = postmanToNative(sample);
    if (!r.ok) throw new Error(r.error);
    const exported = nativeToPostman(r.collection);
    expect(isPostmanCollection(exported)).toBe(true);
    const again = postmanToNative(exported);
    if (!again.ok) throw new Error(again.error);
    const strip = (x: unknown) =>
      JSON.parse(JSON.stringify(x, (k, v) => (k === "id" ? undefined : v)));
    expect(strip(again.collection.items)).toEqual(
      strip(r.collection.items).map((i: { type: string; name: string }) =>
        i.name === "Digest"
          ? {
              ...i,
              request: { ...(i as never as { request: object }).request, auth: { type: "none" } },
            }
          : i,
      ),
    );
  });
});
