import { describe, expect, it } from "vitest";
import { parseCurl, tokenizeShell } from "./curl";

describe("tokenizeShell", () => {
  it("handles quotes, escapes, $'' strings and continuations", () => {
    expect(tokenizeShell(`curl 'a b' "c \\"d\\"" e\\ f $'x\\ny' \\\n -H 'k: v'`)).toEqual([
      "curl",
      "a b",
      'c "d"',
      "e f",
      "x\ny",
      "-H",
      "k: v",
    ]);
  });
});

describe("parseCurl", () => {
  it("imports a devtools-style JSON POST", () => {
    const r = parseCurl(`curl 'https://api.test/v1/users?page=2' \\
      -H 'accept: application/json' \\
      -H 'authorization: Bearer abc.def' \\
      -H 'content-type: application/json' \\
      --data-raw '{"name":"Ann"}' \\
      --compressed`);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.method).toBe("POST");
    expect(r.draft.url).toBe("https://api.test/v1/users?page=2");
    expect(r.draft.params.map((p) => [p.key, p.value])).toEqual([["page", "2"]]);
    expect(r.draft.auth).toEqual({ type: "bearer", token: "abc.def" });
    expect(r.draft.headers.map((h) => h.key)).toEqual(["accept"]);
    expect(r.draft.body).toEqual({ mode: "raw", language: "json", content: '{"name":"Ann"}' });
    expect(r.warnings).toEqual([]);
  });

  it("imports form data, basic auth, cookies and flags", () => {
    const r = parseCurl(
      `curl -X PUT -u admin:pa:ss -b 'sid=1; t=2' -k -L --max-time 5 -d 'a=1' -d 'b=x%20y' https://h.test/form`,
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.draft.method).toBe("PUT");
    expect(r.draft.auth).toEqual({ type: "basic", username: "admin", password: "pa:ss" });
    expect(r.draft.headers).toEqual([
      expect.objectContaining({ key: "Cookie", value: "sid=1; t=2" }),
    ]);
    expect(r.draft.settings).toMatchObject({
      verifySsl: false,
      followRedirects: true,
      timeoutMs: 5000,
    });
    expect(r.draft.body).toMatchObject({
      mode: "urlencoded",
      fields: [
        expect.objectContaining({ key: "a", value: "1" }),
        expect.objectContaining({ key: "b", value: "x y" }),
      ],
    });
  });

  it("imports multipart forms, -G queries, attached option values and HEAD", () => {
    const m = parseCurl(`curl -F 'name=Ann' -F 'avatar=@/tmp/me.png' https://h.test/up`);
    if (!m.ok) throw new Error(m.error);
    expect(m.draft.body.mode).toBe("multipart");
    expect(m.warnings.some((w) => w.includes("me.png"))).toBe(true);
    const g = parseCurl(`curl -G -d q=hello --data-urlencode 'x=a b' https://h.test/search`);
    if (!g.ok) throw new Error(g.error);
    expect(g.draft.method).toBe("GET");
    expect(g.draft.url).toBe("https://h.test/search?q=hello&x=a%20b");
    const a = parseCurl(`curl -XDELETE -H'X-A: 1' https://h.test/x`);
    if (!a.ok) throw new Error(a.error);
    expect(a.draft.method).toBe("DELETE");
    expect(a.draft.headers[0]).toMatchObject({ key: "X-A", value: "1" });
    const h = parseCurl(`curl -I https://h.test`);
    expect(h.ok && h.draft.method).toBe("HEAD");
  });

  it("reports unsupported options and errors clearly", () => {
    const r = parseCurl(`curl --frobnicate https://h.test --cert x.pem`);
    expect(r.ok && r.warnings).toEqual([
      "Unsupported option --frobnicate ignored",
      "Unsupported option --cert ignored",
    ]);
    expect(parseCurl("wget https://x").ok).toBe(false);
    expect(parseCurl("curl -H 'a: b'").ok).toBe(false);
    expect(parseCurl("curl 'unterminated").ok).toBe(false);
  });
});
