import { describe, expect, it } from "vitest";
import { WORKSPACE_ACTIONS, minWorkspaceRole, workspaceRoleCan } from "./permissions";

describe("workspace permission matrix", () => {
  it("grants OWNER every action", () => {
    for (const a of WORKSPACE_ACTIONS) expect(workspaceRoleCan("OWNER", a)).toBe(true);
  });

  it("reserves workspace deletion for OWNER", () => {
    expect(workspaceRoleCan("ADMIN", "workspace:delete")).toBe(false);
    expect(workspaceRoleCan("EDITOR", "workspace:delete")).toBe(false);
    expect(workspaceRoleCan("VIEWER", "workspace:delete")).toBe(false);
  });

  it("lets VIEWER read and execute but not modify or read secrets", () => {
    expect(workspaceRoleCan("VIEWER", "resource:read")).toBe(true);
    expect(workspaceRoleCan("VIEWER", "request:execute")).toBe(true);
    expect(workspaceRoleCan("VIEWER", "resource:write")).toBe(false);
    expect(workspaceRoleCan("VIEWER", "secret:read")).toBe(false);
    expect(workspaceRoleCan("VIEWER", "workspace:update")).toBe(false);
  });

  it("lets EDITOR write resources but not manage the workspace", () => {
    expect(workspaceRoleCan("EDITOR", "resource:write")).toBe(true);
    expect(workspaceRoleCan("EDITOR", "workspace:update")).toBe(false);
    expect(workspaceRoleCan("EDITOR", "workspace:manage_members")).toBe(false);
  });

  it("minWorkspaceRole picks the less privileged role", () => {
    expect(minWorkspaceRole("ADMIN", "VIEWER")).toBe("VIEWER");
    expect(minWorkspaceRole("EDITOR", "OWNER")).toBe("EDITOR");
    expect(minWorkspaceRole("EDITOR", "EDITOR")).toBe("EDITOR");
  });
});

import { orgRoleCan } from "./organizations";

describe("organization permission matrix", () => {
  it("restricts destructive org actions to the owner", () => {
    expect(orgRoleCan("OWNER", "org:delete")).toBe(true);
    expect(orgRoleCan("ADMIN", "org:delete")).toBe(false);
    expect(orgRoleCan("ADMIN", "org:transfer")).toBe(false);
  });
  it("lets admins manage members and workspaces but not editors/viewers", () => {
    expect(orgRoleCan("ADMIN", "org:manage_members")).toBe(true);
    expect(orgRoleCan("ADMIN", "org:create_workspace")).toBe(true);
    expect(orgRoleCan("EDITOR", "org:manage_members")).toBe(false);
    expect(orgRoleCan("VIEWER", "org:view_activity")).toBe(false);
    expect(orgRoleCan("VIEWER", "org:read")).toBe(true);
  });
});
