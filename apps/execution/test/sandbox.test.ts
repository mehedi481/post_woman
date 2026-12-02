import { describe, expect, it } from "vitest";
import type { RunScriptsInput } from "@post-woman/shared";
import { runScripts } from "../src/modules/scripts/sandbox";

function input(over: Partial<RunScriptsInput> & { source?: string }): RunScriptsInput {
  const { source, ...rest } = over;
  return {
    phase: "post",
    scripts: source !== undefined ? [{ label: "Tests", source }] : [],
    variables: {
      global: { g: "1" },
      collection: { c: "2" },
      environment: { host: "env.test", shared: "env" },
      local: { shared: "local" },
    },
    request: { method: "GET", url: "https://api.test/u", headers: [["Accept", "*/*"]], body: null },
    response: {
      status: 200,
      statusText: "OK",
      headers: [
        ["Content-Type", "application/json"],
        ["X-Id", "7"],
      ],
      bodyText: '{"id":7,"user":{"name":"Ann"},"tags":["a","b"]}',
      responseTimeMs: 42,
      size: 50,
    },
    timeoutMs: 1000,
    ...rest,
  };
}

describe("sandbox test API", () => {
  it("runs tests with the documented expect API", async () => {
    const r = await runScripts(
      input({
        source: `
        test("Status code should be 200", () => { expect(response.status).toBe(200); });
        test("Response should contain user data", () => { expect(response.json().id).toBeDefined(); });
        test("header", () => { expect(pw.response.headers.get("x-id")).toBe("7"); });
        test("deep", () => { expect(response.json()).toHaveProperty("user.name", "Ann"); expect(response.json().tags).toEqual(["a","b"]); });
        test("timing", () => { expect(response.responseTime).toBeLessThan(1000); });
        test("negation", () => { expect(response.status).not.toBe(404); });
        test("fails", () => { expect(response.status).toBe(201); });
        pm.test("postman alias", function () { pm.expect(pm.response.code).toBeOneOf([200, 204]); });
      `,
      }),
    );
    expect(r.errors).toEqual([]);
    expect(r.tests.map((t) => [t.name, t.passed])).toEqual([
      ["Status code should be 200", true],
      ["Response should contain user data", true],
      ["header", true],
      ["deep", true],
      ["timing", true],
      ["negation", true],
      ["fails", false],
      ["postman alias", true],
    ]);
    expect(r.tests[6]!.error).toBe("Expected: 200 to be 201");
  });

  it("reads and writes variables by scope with precedence", async () => {
    const r = await runScripts(
      input({
        source: `
        console.log("shared is", pw.variables.get("shared"), pw.environment.get("host"));
        pw.environment.set("token", "abc");
        pw.collectionVariables.set("n", 5);
        pw.globals.unset("g");
        pw.variables.set("tmp", "x");
        console.log(pw.variables.replaceIn("https://{{host}}/{{tmp}}"));
      `,
      }),
    );
    expect(r.logs.map((l) => l.message)).toEqual([
      "shared is local env.test",
      "https://env.test/x",
    ]);
    expect(r.variableChanges).toEqual([
      { scope: "environment", key: "token", value: "abc" },
      { scope: "collection", key: "n", value: "5" },
      { scope: "global", key: "g", value: null },
      { scope: "local", key: "tmp", value: "x" },
    ]);
  });

  it("lets pre-request scripts modify the request; post-request cannot", async () => {
    const pre = await runScripts(
      input({
        phase: "pre",
        response: null,
        source: `pw.request.headers.set("X-Sig", "s1"); pw.request.url = pw.request.url + "?t=1"; pw.request.method = "post"; pw.request.body = {a:1};`,
      }),
    );
    expect(pre.errors).toEqual([]);
    expect(pre.request).toEqual({
      method: "POST",
      url: "https://api.test/u?t=1",
      headers: [
        ["Accept", "*/*"],
        ["X-Sig", "s1"],
      ],
      body: '{"a":1}',
    });
    const post = await runScripts(input({ source: `pw.request.url = "x";` }));
    expect(post.request).toBeNull();
  });

  it("reports script errors per script and keeps running later scripts", async () => {
    const r = await runScripts(
      input({
        scripts: [
          { label: "Collection pre-request", source: "nope();" },
          { label: "Request pre-request", source: "console.log('still ran'); syntax error here" },
          { label: "Third", source: "console.log('third')" },
        ],
      }),
    );
    expect(r.errors[0]).toMatch(/^Collection pre-request: ReferenceError/);
    expect(r.errors[1]).toMatch(/^Request pre-request: SyntaxError/);
    expect(r.logs.map((l) => l.message)).toEqual(["third"]);
  });
});

describe("sandbox isolation", () => {
  it("exposes no Node, network or timer APIs", async () => {
    const r = await runScripts(
      input({
        source: `console.log([typeof require, typeof process, typeof fetch, typeof XMLHttpRequest, typeof setTimeout, typeof module, typeof Buffer, typeof WebSocket].join(","));
               try { const F = (function(){}).constructor; console.log(typeof F("return this")().process); } catch (e) { console.log("blocked"); }`,
      }),
    );
    expect(r.logs[0]!.message).toBe(
      "undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined",
    );
    expect(r.logs[1]!.message).toBe("undefined");
  });

  it("stops infinite loops", async () => {
    const started = Date.now();
    const r = await runScripts(input({ timeoutMs: 300, source: "while (true) {}" }));
    expect(Date.now() - started).toBeLessThan(2000);
    expect(r.errors).toEqual(["Tests: Script timed out"]);
  });

  it("stops memory exhaustion", async () => {
    const r = await runScripts(
      input({ timeoutMs: 5000, source: "let a = []; while (true) a.push('x'.repeat(100000));" }),
    );
    expect(r.errors.length).toBe(1);
    expect(r.errors[0]).toMatch(/memory|InternalError|RangeError|timed out/i);
  });

  it("stops runaway recursion", async () => {
    const r = await runScripts(input({ source: "function f(){ return f(); } f();" }));
    expect(r.errors[0]).toMatch(/stack|RangeError|InternalError/i);
  });

  it("does not leak state between runs", async () => {
    await runScripts(input({ source: "globalThis.leak = 42;" }));
    const r = await runScripts(input({ source: "console.log(typeof globalThis.leak)" }));
    expect(r.logs[0]!.message).toBe("undefined");
  });
});
