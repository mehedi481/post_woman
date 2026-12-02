import { beforeEach, describe, expect, it } from "vitest";
import { getPrisma } from "@post-woman/database";
import { REDACTED, emptyRequestDraft } from "@post-woman/shared";
import { getWorkspaceAccess } from "@/server/authz/workspace";
import { createCollection } from "@/server/collections/service";
import {
  acceptInvitation,
  createInvitation,
  listInvitations,
  previewInvitation,
  rejectInvitation,
  revokeInvitation,
} from "@/server/organizations/invitations";
import {
  createOrganization,
  createOrgWorkspace,
  deleteOrganization,
  getOrganizationDetail,
  listOrganizations,
  removeMember,
  transferOwnership,
  updateMemberRole,
} from "@/server/organizations/service";
import {
  listWorkspaceMembers,
  removeWorkspaceMember,
  setWorkspaceMember,
} from "@/server/organizations/workspace-members";
import { createSavedRequest, updateSavedRequest } from "@/server/requests/service";
import {
  getRequestVersion,
  listRequestVersions,
  restoreRequestVersion,
} from "@/server/requests/versions";
import { listWorkspacesForUser } from "@/server/workspaces/service";
import { asCurrent, createUser, resetDatabase } from "./helpers";

const db = getPrisma();
const rejects = (p: Promise<unknown>, code: string) => expect(p).rejects.toMatchObject({ code });

beforeEach(async () => {
  await resetDatabase();
});

async function inviteAndAccept(
  orgId: string,
  inviter: Awaited<ReturnType<typeof createUser>>,
  invitee: Awaited<ReturnType<typeof createUser>>,
  role: "ADMIN" | "EDITOR" | "VIEWER",
  workspaceIds: string[] = [],
) {
  const r = await createInvitation(asCurrent(inviter), orgId, {
    email: invitee.email,
    role,
    workspaceIds,
  });
  const token = r.link!.split("/invitations/")[1]!;
  return acceptInvitation(asCurrent(invitee), token);
}

describe("organizations", () => {
  it("creates an org with the creator as owner and a shared General workspace", async () => {
    const owner = await createUser("Owner");
    const org = await createOrganization(owner.id, { name: "Acme" });
    const list = await listOrganizations(owner.id);
    expect(list).toEqual([
      expect.objectContaining({ id: org.id, name: "Acme", role: "OWNER", memberCount: 1 }),
    ]);
    const ws = await listWorkspacesForUser(owner.id);
    expect(ws.find((w) => w.id === org.defaultWorkspaceId)).toMatchObject({
      type: "ORGANIZATION",
      role: "OWNER",
      organization: { id: org.id, name: "Acme" },
    });
    const outsider = await createUser("Outsider");
    await rejects(getOrganizationDetail(outsider.id, org.id), "NOT_FOUND");
    expect(await getWorkspaceAccess(outsider.id, org.defaultWorkspaceId)).toBeNull();
  });
});

describe("invitations", () => {
  it("hashes tokens, binds acceptance to the invited verified email, and is single-use", async () => {
    const owner = await createUser("Owner");
    const invitee = await createUser("Invitee");
    const stranger = await createUser("Stranger");
    const org = await createOrganization(owner.id, { name: "Acme" });
    const r = await createInvitation(asCurrent(owner), org.id, {
      email: invitee.email.toUpperCase(),
      role: "EDITOR",
      workspaceIds: [org.defaultWorkspaceId],
    });
    expect(r.delivery).toBe("not_configured");
    const token = r.link!.split("/invitations/")[1]!;
    const row = await db.invitation.findFirstOrThrow({});
    expect(row.tokenHash).not.toBe(token);
    expect(row.email).toBe(invitee.email);
    expect(JSON.stringify(row)).not.toContain(token);

    expect(await previewInvitation(token)).toMatchObject({
      organizationName: "Acme",
      role: "EDITOR",
      status: "PENDING",
    });
    await rejects(acceptInvitation(asCurrent(stranger), token), "FORBIDDEN");
    await rejects(
      acceptInvitation({ ...asCurrent(invitee), emailVerified: false }, token),
      "FORBIDDEN",
    );

    const accepted = await acceptInvitation(asCurrent(invitee), token);
    expect(accepted.workspaceId).toBe(org.defaultWorkspaceId);
    expect((await getWorkspaceAccess(invitee.id, org.defaultWorkspaceId))?.role).toBe("EDITOR");
    await rejects(acceptInvitation(asCurrent(invitee), token), "CONFLICT");
    await rejects(previewInvitation("not-a-real-token-but-long-enough"), "NOT_FOUND");
  });

  it("prevents duplicates, enforces inviter rank, and supports revoke, reject and expiry", async () => {
    const owner = await createUser("Owner");
    const admin = await createUser("Admin");
    const target = await createUser("Target");
    const org = await createOrganization(owner.id, { name: "Acme" });
    await inviteAndAccept(org.id, owner, admin, "ADMIN");

    await rejects(
      createInvitation(asCurrent(admin), org.id, {
        email: target.email,
        role: "ADMIN",
        workspaceIds: [],
      }),
      "FORBIDDEN",
    );
    const first = await createInvitation(asCurrent(admin), org.id, {
      email: target.email,
      role: "VIEWER",
      workspaceIds: [],
    });
    await rejects(
      createInvitation(asCurrent(owner), org.id, {
        email: target.email,
        role: "EDITOR",
        workspaceIds: [],
      }),
      "CONFLICT",
    );
    await rejects(
      createInvitation(asCurrent(owner), org.id, {
        email: admin.email,
        role: "EDITOR",
        workspaceIds: [],
      }),
      "CONFLICT",
    );
    expect((await listInvitations(owner.id, org.id)).map((i) => i.email)).toEqual([target.email]);

    await revokeInvitation(owner.id, first.invitation.id);
    await rejects(
      acceptInvitation(asCurrent(target), first.link!.split("/invitations/")[1]!),
      "CONFLICT",
    );

    const second = await createInvitation(asCurrent(owner), org.id, {
      email: target.email,
      role: "EDITOR",
      workspaceIds: [],
    });
    await rejectInvitation(asCurrent(target), second.link!.split("/invitations/")[1]!);
    expect((await previewInvitation(second.link!.split("/invitations/")[1]!)).status).toBe(
      "REJECTED",
    );

    const third = await createInvitation(asCurrent(owner), org.id, {
      email: target.email,
      role: "EDITOR",
      workspaceIds: [],
    });
    await db.invitation.update({
      where: { id: third.invitation.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await rejects(
      acceptInvitation(asCurrent(target), third.link!.split("/invitations/")[1]!),
      "CONFLICT",
    );
    // Expiry frees the slot for a new invitation.
    await createInvitation(asCurrent(owner), org.id, {
      email: target.email,
      role: "EDITOR",
      workspaceIds: [],
    });
  });

  it("rejects workspace grants outside the organization", async () => {
    const owner = await createUser("Owner");
    const org = await createOrganization(owner.id, { name: "A" });
    const other = await createOrganization(owner.id, { name: "B" });
    await rejects(
      createInvitation(asCurrent(owner), org.id, {
        email: "x@example.test",
        role: "EDITOR",
        workspaceIds: [other.defaultWorkspaceId],
      }),
      "VALIDATION_FAILED",
    );
  });
});

describe("roles and workspace membership", () => {
  it("enforces invitation-only workspaces and role caps", async () => {
    const owner = await createUser("Owner");
    const editor = await createUser("Editor");
    const viewer = await createUser("Viewer");
    const org = await createOrganization(owner.id, { name: "Acme" });
    const secret = await createOrgWorkspace(owner.id, org.id, { name: "Secret project" });
    await inviteAndAccept(org.id, owner, editor, "EDITOR");
    await inviteAndAccept(org.id, owner, viewer, "VIEWER", [org.defaultWorkspaceId]);

    expect(await getWorkspaceAccess(editor.id, secret.id)).toBeNull(); // not a member
    await rejects(
      setWorkspaceMember(owner.id, secret.id, viewer.id, "EDITOR"),
      "VALIDATION_FAILED",
    ); // above org role
    await setWorkspaceMember(owner.id, secret.id, editor.id, "EDITOR");
    expect((await getWorkspaceAccess(editor.id, secret.id))?.role).toBe("EDITOR");
    await rejects(setWorkspaceMember(editor.id, secret.id, viewer.id, "VIEWER"), "FORBIDDEN"); // editors can't manage members

    // Editors write, viewers read.
    const col = await createCollection(editor.id, secret.id, { name: "API" });
    const viewerCol = createCollection(viewer.id, org.defaultWorkspaceId, { name: "nope" });
    await rejects(viewerCol, "FORBIDDEN");
    expect(col.name).toBe("API");

    const members = await listWorkspaceMembers(owner.id, secret.id);
    expect(members.find((m) => m.userId === owner.id)).toMatchObject({
      implicit: true,
      effectiveRole: "OWNER",
    });
    expect(members.find((m) => m.userId === viewer.id)?.effectiveRole).toBeNull();

    await removeWorkspaceMember(owner.id, secret.id, editor.id);
    expect(await getWorkspaceAccess(editor.id, secret.id)).toBeNull();
  });

  it("applies member management rules, ownership transfer and removal", async () => {
    const owner = await createUser("Owner");
    const admin = await createUser("Admin");
    const admin2 = await createUser("Admin2");
    const editor = await createUser("Editor");
    const org = await createOrganization(owner.id, { name: "Acme" });
    await inviteAndAccept(org.id, owner, admin, "ADMIN");
    await inviteAndAccept(org.id, owner, admin2, "ADMIN");
    await inviteAndAccept(org.id, owner, editor, "EDITOR", [org.defaultWorkspaceId]);

    await rejects(updateMemberRole(admin.id, org.id, owner.id, "VIEWER"), "FORBIDDEN");
    await rejects(updateMemberRole(admin.id, org.id, admin2.id, "VIEWER"), "FORBIDDEN");
    await rejects(updateMemberRole(admin.id, org.id, editor.id, "ADMIN"), "FORBIDDEN");
    await updateMemberRole(admin.id, org.id, editor.id, "VIEWER");
    expect((await getWorkspaceAccess(editor.id, org.defaultWorkspaceId))?.role).toBe("VIEWER");
    await rejects(removeMember(owner.id, org.id, owner.id), "FORBIDDEN"); // owner can't leave

    await rejects(transferOwnership(admin.id, org.id, admin.id, "Acme"), "FORBIDDEN");
    await rejects(transferOwnership(owner.id, org.id, admin.id, "wrong"), "VALIDATION_FAILED");
    await transferOwnership(owner.id, org.id, admin.id, "Acme");
    const detail = await getOrganizationDetail(admin.id, org.id);
    expect(detail.members.find((m) => m.userId === admin.id)?.role).toBe("OWNER");
    expect(detail.members.find((m) => m.userId === owner.id)?.role).toBe("ADMIN");
    await rejects(deleteOrganization(owner.id, org.id, "Acme"), "FORBIDDEN");

    await removeMember(admin.id, org.id, editor.id);
    expect(await getWorkspaceAccess(editor.id, org.defaultWorkspaceId)).toBeNull();
    expect(await db.workspaceMember.count({ where: { userId: editor.id } })).toBe(0);

    await rejects(deleteOrganization(admin.id, org.id, "nope"), "VALIDATION_FAILED");
    await deleteOrganization(admin.id, org.id, "Acme");
    expect(await getWorkspaceAccess(admin.id, org.defaultWorkspaceId)).toBeNull();
    expect(await listOrganizations(admin.id)).toEqual([]);
  });

  it("isolates organizations from each other", async () => {
    const a = await createUser("A");
    const b = await createUser("B");
    const orgA = await createOrganization(a.id, { name: "A" });
    const orgB = await createOrganization(b.id, { name: "B" });
    await rejects(getOrganizationDetail(a.id, orgB.id), "NOT_FOUND");
    await rejects(createOrgWorkspace(a.id, orgB.id, { name: "x" }), "NOT_FOUND");
    await rejects(
      createInvitation(asCurrent(a), orgB.id, {
        email: "x@example.test",
        role: "VIEWER",
        workspaceIds: [],
      }),
      "NOT_FOUND",
    );
    await rejects(setWorkspaceMember(a.id, orgB.defaultWorkspaceId, b.id, "VIEWER"), "NOT_FOUND");
    expect((await listWorkspacesForUser(a.id)).map((w) => w.id)).not.toContain(
      orgB.defaultWorkspaceId,
    );
    void orgA;
  });
});

describe("change history", () => {
  it("lists, shows (redacted for viewers) and restores versions", async () => {
    const owner = await createUser("Owner");
    const viewer = await createUser("Viewer");
    const org = await createOrganization(owner.id, { name: "Acme" });
    await inviteAndAccept(org.id, owner, viewer, "VIEWER", [org.defaultWorkspaceId]);
    const col = await createCollection(owner.id, org.defaultWorkspaceId, { name: "C" });
    const r = await createSavedRequest(owner.id, col.id, {
      name: "v1",
      draft: {
        ...emptyRequestDraft(),
        url: "https://a.test/1",
        auth: { type: "bearer", token: "hist-tok" },
      },
    });
    // Second author ⇒ a new snapshot immediately.
    await db.requestVersion.updateMany({
      where: { requestId: r.id },
      data: { createdAt: new Date(Date.now() - 10 * 60 * 1000) },
    });
    const v2 = await updateSavedRequest(owner.id, r.id, {
      name: "v2",
      draft: {
        ...emptyRequestDraft(),
        url: "https://a.test/2",
        auth: { type: "bearer", token: "hist-tok" },
      },
      expectedVersion: 1,
    });
    const versions = await listRequestVersions(viewer.id, r.id);
    expect(versions.map((v) => v.version)).toEqual([2, 1]);
    const old = await getRequestVersion(viewer.id, r.id, 1);
    expect(old.draft.url).toBe("https://a.test/1");
    expect(old.draft.auth).toEqual({ type: "bearer", token: REDACTED });
    await rejects(restoreRequestVersion(viewer.id, r.id, 1, v2.version), "FORBIDDEN");
    const restored = await restoreRequestVersion(owner.id, r.id, 1, v2.version);
    expect(restored).toMatchObject({ name: "v1", version: 3 });
    expect(restored.draft.url).toBe("https://a.test/1");
  });
});
