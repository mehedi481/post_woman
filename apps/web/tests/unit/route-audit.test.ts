import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Authorization audit: every application API route must (1) go through the `route()`
 * wrapper (same-origin check, rate limit, safe errors) and (2) authenticate the caller.
 * Public endpoints are listed explicitly with the reason.
 */
const API_DIR = path.resolve(import.meta.dirname, "../../src/app/api");
const PUBLIC: Record<string, string> = {
  "auth/[...all]/route.ts": "Better Auth endpoints (own CSRF/session handling)",
  "health/route.ts": "health probe, returns no data",
};
const AUTH_CALLS = /\b(requireUser|userAndId|userAndWorkspace|userAndOrg)\(/;

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === "route.ts" ? [full] : [];
  });
}

describe("API route authorization audit", () => {
  const files = routeFiles(API_DIR);
  it("finds the route files", () => {
    expect(files.length).toBeGreaterThan(30);
  });

  for (const file of files) {
    const rel = path.relative(API_DIR, file);
    it(`${rel} is wrapped and authenticated`, () => {
      const src = readFileSync(file, "utf8");
      if (PUBLIC[rel]) return;
      const handlers = [...src.matchAll(/export const (GET|POST|PUT|PATCH|DELETE)\s*=\s*(\w+)\(/g)];
      expect(handlers.length, "exports at least one handler").toBeGreaterThan(0);
      for (const h of handlers) expect(h[2], `${h[1]} must use route()`).toBe("route");
      expect(src, "must authenticate the caller").toMatch(AUTH_CALLS);
      expect(src).not.toMatch(/export (async )?function (GET|POST|PUT|PATCH|DELETE)/);
    });
  }
});
