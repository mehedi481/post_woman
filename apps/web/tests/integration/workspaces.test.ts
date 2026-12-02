import { beforeEach, describe, expect, it } from "vitest";
import { getPrisma } from "@post-woman/database";
import { getWorkspaceAccess, requireWorkspacePermission } from "@/server/authz/workspace";
import { AppError } from "@/server/errors";
import {
  createPersonalWorkspace,
  deleteWorkspace,
  ensureDefaultWorkspace,
  listWorkspacesForUser,
  provisionDefaultWorkspace,
  updateWorkspace,
} from "@/server/workspaces/service";
import { createOrganization, createUser, resetDatabase } from "./helpers";

const db = getPrisma();

async function expectAppError(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toBeInstanceOf(AppError);
  await expect(p).rejects.toMatchObject({ code });
}

beforeEach(async () => {
  await resetDatabase();
});

describe("personal workspace provisioning", () => {
  it("creates exactly one default workspace with OWNER membership and an audit entry", async () => {
    const user = await createUser();
    const ws = await provisionDefaultWorkspace(user);
    expect(ws.type).toBe("PERSONAL");
    expect(ws.ownerUserId).toBe(user.id);
    expect(ws.organizationId).toBeNull();
    const members = await db.workspaceMember.findMany({ where: { workspaceId: ws.id } });
    expect(members).toEqual([expect.objectContaining({ userId: user.id, role: "OWNER" })]);
    expect(
      await db.activityLog.count({ where: { workspaceId: ws.id, action: "workspace.created" } }),
    ).toBe(1);
  });

  it("is idempotent under concurrent calls", async () => {
    const user = await createUser();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => ensureDefaultWorkspace(user)),
    );
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await db.workspace.count({ where: { ownerUserId: user.id } })).toBe(1);
  });
});

describe("tenant isolation", () => {
  it("never exposes another user's personal workspace", async () => {
    const alice = await createUser("Alice");
    const bob = await createUser("Bob");
    const aliceWs = await provisionDefaultWorkspace(alice);
    await provisionDefaultWorkspace(bob);

    expect(await getWorkspaceAccess(bob.id, aliceWs.id)).toBeNull();
    const bobList = await listWorkspacesForUser(bob.id);
    expect(bobList.map((w) => w.id)).not.toContain(aliceWs.id);

    await expectAppError(
      requireWorkspacePermission(bob.id, aliceWs.id, "workspace:read"),
      "NOT_FOUND",
    );
    await expectAppError(
      updateWorkspace(bob.id, aliceWs.id, { name: "x", expectedVersion: 1 }),
      "NOT_FOUND",
    );
    await expectAppError(deleteWorkspace(bob.id, aliceWs.id), "NOT_FOUND");
    expect((await db.workspace.findUniqueOrThrow({ where: { id: aliceWs.id } })).name).toBe(
      "My Workspace",
    );
  });

  it("ignores a forged membership row on someone else's personal workspace", async () => {
    const alice = await createUser("Alice");
    const mallory = await createUser("Mallory");
    const aliceWs = await provisionDefaultWorkspace(alice);
    await db.workspaceMember.create({
      data: { workspaceId: aliceWs.id, userId: mallory.id, role: "OWNER" },
    });
    expect(await getWorkspaceAccess(mallory.id, aliceWs.id)).toBeNull();
    expect((await listWorkspacesForUser(mallory.id)).map((w) => w.id)).not.toContain(aliceWs.id);
  });

  it("restricts organization workspaces to org members, invitation-only for non-admins", async () => {
    const owner = await createUser("Owner");
    const editor = await createUser("Editor");
    const outsider = await createUser("Outsider");
    const org = await createOrganization("acme");
    await db.organizationMember.createMany({
      data: [
        { organizationId: org.id, userId: owner.id, role: "OWNER" },
        { organizationId: org.id, userId: editor.id, role: "EDITOR" },
      ],
    });
    const ws = await db.workspace.create({
      data: { name: "Acme API", type: "ORGANIZATION", organizationId: org.id, settings: {} },
    });

    expect((await getWorkspaceAccess(owner.id, ws.id))?.role).toBe("OWNER");
    expect(await getWorkspaceAccess(editor.id, ws.id)).toBeNull();
    expect(await getWorkspaceAccess(outsider.id, ws.id)).toBeNull();

    await db.workspaceMember.create({
      data: { workspaceId: ws.id, userId: editor.id, role: "ADMIN" },
    });
    expect((await getWorkspaceAccess(editor.id, ws.id))?.role).toBe("EDITOR"); // capped by org role
    expect((await listWorkspacesForUser(editor.id)).map((w) => w.id)).toContain(ws.id);

    // A workspace row without org membership (e.g. after removal) grants nothing.
    await db.workspaceMember.create({
      data: { workspaceId: ws.id, userId: outsider.id, role: "EDITOR" },
    });
    expect(await getWorkspaceAccess(outsider.id, ws.id)).toBeNull();
    expect((await listWorkspacesForUser(outsider.id)).map((w) => w.id)).not.toContain(ws.id);

    await db.organization.update({ where: { id: org.id }, data: { deletedAt: new Date() } });
    expect(await getWorkspaceAccess(owner.id, ws.id)).toBeNull();
  });
});

describe("workspace mutations", () => {
  it("creates additional personal workspaces with valid ownership", async () => {
    const user = await createUser();
    const ws = await createPersonalWorkspace(user.id, { name: "Side" });
    const row = await db.workspace.findUniqueOrThrow({ where: { id: ws.id } });
    expect(row).toMatchObject({
      type: "PERSONAL",
      ownerUserId: user.id,
      organizationId: null,
      defaultForUserId: null,
    });
    expect(ws.role).toBe("OWNER");
  });

  it("detects concurrent modification via expectedVersion", async () => {
    const user = await createUser();
    const ws = await provisionDefaultWorkspace(user);
    const updated = await updateWorkspace(user.id, ws.id, { name: "First", expectedVersion: 1 });
    expect(updated.version).toBe(2);
    await expectAppError(
      updateWorkspace(user.id, ws.id, { name: "Stale", expectedVersion: 1 }),
      "CONFLICT",
    );
    expect((await db.workspace.findUniqueOrThrow({ where: { id: ws.id } })).name).toBe("First");
  });

  it("refuses to delete the default workspace but soft-deletes others", async () => {
    const user = await createUser();
    const def = await provisionDefaultWorkspace(user);
    await expectAppError(deleteWorkspace(user.id, def.id), "FORBIDDEN");

    const side = await createPersonalWorkspace(user.id, { name: "Side" });
    await deleteWorkspace(user.id, side.id);
    const row = await db.workspace.findUniqueOrThrow({ where: { id: side.id } });
    expect(row.deletedAt).not.toBeNull();
    expect(await getWorkspaceAccess(user.id, side.id)).toBeNull();
    expect((await listWorkspacesForUser(user.id)).map((w) => w.id)).toEqual([def.id]);
  });

  it("denies org VIEWERs from updating workspace settings", async () => {
    const viewer = await createUser("Viewer");
    const org = await createOrganization("viewer-org");
    await db.organizationMember.create({
      data: { organizationId: org.id, userId: viewer.id, role: "VIEWER" },
    });
    const ws = await db.workspace.create({
      data: {
        name: "Shared",
        type: "ORGANIZATION",
        organizationId: org.id,
        settings: {},
        members: { create: { userId: viewer.id, role: "VIEWER" } },
      },
    });
    await expectAppError(
      updateWorkspace(viewer.id, ws.id, { name: "x", expectedVersion: 1 }),
      "FORBIDDEN",
    );
  });
});
