import { describe, expect, it } from "vitest";
import {
  createResolver,
  interpolate,
  maskSecrets,
  mergeVariableLayers,
  referencedVariables,
} from "./variables";

describe("variables", () => {
  const vars = mergeVariableLayers({
    global: { host: { value: "global.test" }, only_global: { value: "g" } },
    collection: { host: { value: "collection.test" }, version: { value: "v1" } },
    environment: { host: { value: "env.test" }, token: { value: "tok-SECRET", secret: true } },
    local: { version: { value: "v2" } },
  });

  it("applies precedence Global < Collection < Environment < Local", () => {
    expect(vars.get("host")).toMatchObject({ value: "env.test", scope: "environment" });
    expect(vars.get("version")).toMatchObject({ value: "v2", scope: "local" });
    expect(vars.get("only_global")?.scope).toBe("global");
  });

  it("interpolates, tolerates whitespace, and reports unresolved names", () => {
    const r = interpolate("https://{{host}}/{{ version }}/{{missing}}", vars);
    expect(r.value).toBe("https://env.test/v2/{{missing}}");
    expect(r.unresolved).toEqual(["missing"]);
  });

  it("tracks secrets used and masks them", () => {
    const r = interpolate("Bearer {{token}}", vars);
    expect(r.value).toBe("Bearer tok-SECRET");
    expect(r.secretsUsed).toEqual(["tok-SECRET"]);
    expect(maskSecrets("Authorization: Bearer tok-SECRET", r.secretsUsed)).toBe(
      "Authorization: Bearer ••••••",
    );
  });

  it("resolves nested references and stops on cycles", () => {
    const nested = mergeVariableLayers({
      environment: {
        base: { value: "https://{{host}}" },
        host: { value: "h.test" },
        a: { value: "{{b}}" },
        b: { value: "{{a}}" },
      },
    });
    expect(interpolate("{{base}}/x", nested).value).toBe("https://h.test/x");
    expect(() => interpolate("{{a}}", nested)).not.toThrow();
  });

  it("generates dynamic variables per occurrence", () => {
    const r = interpolate(
      "{{$guid}} {{$guid}} {{$timestamp}} {{$randomInt}} {{$randomEmail}}",
      new Map(),
    );
    const [g1, g2, ts, n, email] = r.value.split(" ");
    expect(g1).toMatch(/^[0-9a-f-]{36}$/);
    expect(g1).not.toBe(g2);
    expect(Number(ts)).toBeGreaterThan(1_700_000_000);
    expect(Number(n)).toBeGreaterThanOrEqual(0);
    expect(email).toMatch(/@example\.com$/);
    expect(r.unresolved).toEqual([]);
  });

  it("createResolver accumulates across calls; referencedVariables skips dynamics", () => {
    const r = createResolver(vars);
    r.resolve("{{host}}");
    r.resolve("{{nope}} {{token}}");
    expect([...r.unresolved]).toEqual(["nope"]);
    expect([...r.secrets]).toEqual(["tok-SECRET"]);
    expect(referencedVariables("{{a}} {{$guid}} {{ b }}")).toEqual(["a", "b"]);
  });
});
