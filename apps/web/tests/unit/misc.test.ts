import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/features/auth/safe-next";
import { redact } from "@/server/logger";

describe("safeNextPath", () => {
  it("accepts same-origin relative paths", () => {
    expect(safeNextPath("/w/abc?x=1")).toBe("/w/abc?x=1");
  });
  it("rejects absolute, protocol-relative and backslash URLs", () => {
    expect(safeNextPath("https://evil.test")).toBe("/");
    expect(safeNextPath("//evil.test")).toBe("/");
    expect(safeNextPath("/\\evil.test")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });
});

describe("redact", () => {
  it("masks sensitive keys at any depth", () => {
    const out = redact({
      user: "a",
      password: "p",
      nested: { Authorization: "Bearer x", list: [{ apiKey: "k", ok: 1 }] },
    });
    expect(out).toEqual({
      user: "a",
      password: "[REDACTED]",
      nested: { Authorization: "[REDACTED]", list: [{ apiKey: "[REDACTED]", ok: 1 }] },
    });
  });
});
