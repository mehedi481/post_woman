import { describe, expect, it } from "vitest";
import { resolveWorkspaceRole, type RoleResolutionInput } from "@/server/authz/resolve";

const base: RoleResolutionInput = {
  userId: "u1",
  type: "PERSONAL",
  ownerUserId: "u1",
  workspaceMemberRole: "OWNER",
  organizationDeleted: null,
  organizationRole: null,
};

describe("resolveWorkspaceRole — personal", () => {
  it("grants OWNER to the owner holding the OWNER membership", () => {
    expect(resolveWorkspaceRole(base)).toBe("OWNER");
  });
  it("denies a non-owner even if a membership row exists", () => {
    expect(resolveWorkspaceRole({ ...base, userId: "u2" })).toBeNull();
    expect(
      resolveWorkspaceRole({ ...base, ownerUserId: "u2", workspaceMemberRole: "EDITOR" }),
    ).toBeNull();
  });
  it("denies the owner without a membership row", () => {
    expect(resolveWorkspaceRole({ ...base, workspaceMemberRole: null })).toBeNull();
  });
});

describe("resolveWorkspaceRole — organization", () => {
  const org: RoleResolutionInput = {
    userId: "u1",
    type: "ORGANIZATION",
    ownerUserId: null,
    workspaceMemberRole: null,
    organizationDeleted: false,
    organizationRole: null,
  };
  it("org OWNER and ADMIN see every org workspace", () => {
    expect(resolveWorkspaceRole({ ...org, organizationRole: "OWNER" })).toBe("OWNER");
    expect(resolveWorkspaceRole({ ...org, organizationRole: "ADMIN" })).toBe("ADMIN");
  });
  it("org EDITOR/VIEWER need a workspace membership (invitation-only)", () => {
    expect(resolveWorkspaceRole({ ...org, organizationRole: "EDITOR" })).toBeNull();
    expect(resolveWorkspaceRole({ ...org, organizationRole: "VIEWER" })).toBeNull();
  });
  it("caps the workspace role by the org role", () => {
    expect(
      resolveWorkspaceRole({ ...org, organizationRole: "VIEWER", workspaceMemberRole: "ADMIN" }),
    ).toBe("VIEWER");
    expect(
      resolveWorkspaceRole({ ...org, organizationRole: "EDITOR", workspaceMemberRole: "VIEWER" }),
    ).toBe("VIEWER");
    expect(
      resolveWorkspaceRole({ ...org, organizationRole: "EDITOR", workspaceMemberRole: "OWNER" }),
    ).toBe("EDITOR");
  });
  it("denies non-members of the organization even with a stale workspace row", () => {
    expect(resolveWorkspaceRole({ ...org, workspaceMemberRole: "EDITOR" })).toBeNull();
  });
  it("denies access when the organization is deleted or missing", () => {
    expect(
      resolveWorkspaceRole({ ...org, organizationRole: "OWNER", organizationDeleted: true }),
    ).toBeNull();
    expect(
      resolveWorkspaceRole({ ...org, organizationRole: "OWNER", organizationDeleted: null }),
    ).toBeNull();
  });
});
