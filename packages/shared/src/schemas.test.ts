import { describe, expect, it } from "vitest";
import { changePasswordInputSchema, registerInputSchema } from "./auth";
import { updateWorkspaceInputSchema, workspaceNameSchema } from "./workspace";

describe("schemas", () => {
  it("normalizes registration email and enforces password length", () => {
    const ok = registerInputSchema.parse({
      name: " A ",
      email: " A@B.Test ",
      password: "0123456789",
    });
    expect(ok.email).toBe("a@b.test");
    expect(ok.name).toBe("A");
    expect(
      registerInputSchema.safeParse({ name: "A", email: "a@b.test", password: "short" }).success,
    ).toBe(false);
  });

  it("rejects mismatched password confirmation", () => {
    const r = changePasswordInputSchema.safeParse({
      currentPassword: "x",
      newPassword: "0123456789",
      confirmPassword: "0123456780",
    });
    expect(r.success).toBe(false);
  });

  it("trims workspace names and rejects blanks/overlong", () => {
    expect(workspaceNameSchema.parse("  API  ")).toBe("API");
    expect(workspaceNameSchema.safeParse("   ").success).toBe(false);
    expect(workspaceNameSchema.safeParse("x".repeat(101)).success).toBe(false);
  });

  it("requires expectedVersion and at least one field on update", () => {
    expect(updateWorkspaceInputSchema.safeParse({ name: "x" }).success).toBe(false);
    expect(updateWorkspaceInputSchema.safeParse({ expectedVersion: 1 }).success).toBe(false);
    expect(updateWorkspaceInputSchema.safeParse({ name: "x", expectedVersion: 1 }).success).toBe(
      true,
    );
  });
});
