import { beforeEach, describe, expect, it } from "vitest";
import { getPrisma } from "@post-woman/database";
import { REDACTED, emptyRequestDraft, type RequestDraft } from "@post-woman/shared";
import {
  createCollection,
  createFolder,
  deleteFolder,
  duplicateCollection,
  getCollectionDetail,
  getWorkspaceTree,
  moveItem,
  updateCollection,
  updateFolder,
} from "@/server/collections/service";
import {
  createEnvironment,
  getEnvironmentDetail,
  listEnvironments,
  updateEnvironment,
} from "@/server/environments/service";
import { loadVariables, resolveInheritedAuth } from "@/server/execution/context";
import { getHistoryDetail, listHistory, recordHistory } from "@/server/history/service";
import { createSavedRequest, getSavedRequest, updateSavedRequest } from "@/server/requests/service";
import { provisionDefaultWorkspace } from "@/server/workspaces/service";
import { createOrganization, createUser, resetDatabase } from "./helpers";

const db = getPrisma();

function draft(over: Partial<RequestDraft> = {}): RequestDraft {
  return { ...emptyRequestDraft(), url: "https://api.test/x", ...over };
}

async function rejects(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toMatchObject({ code });
}

/** Org workspace with an editor and a viewer. */
async function sharedWorkspace() {
  const owner = await createUser("Owner");
  const editor = await createUser("Editor");
  const viewer = await createUser("Viewer");
  const org = await createOrganization(`org-${owner.id.slice(0, 6)}`);
  await db.organizationMember.createMany({
    data: [
      { organizationId: org.id, userId: owner.id, role: "OWNER" },
      { organizationId: org.id, userId: editor.id, role: "EDITOR" },
      { organizationId: org.id, userId: viewer.id, role: "VIEWER" },
    ],
  });
  const ws = await db.workspace.create({
    data: {
      name: "Team",
      type: "ORGANIZATION",
      organizationId: org.id,
      settings: {},
      members: {
        create: [
          { userId: editor.id, role: "EDITOR" },
          { userId: viewer.id, role: "VIEWER" },
        ],
      },
    },
  });
  return { owner, editor, viewer, ws };
}

beforeEach(async () => {
  await resetDatabase();
});

describe("collections, folders, requests", () => {
  it("builds a tree and isolates it from other users", async () => {
    const alice = await createUser("Alice");
    const bob = await createUser("Bob");
    const ws = await provisionDefaultWorkspace(alice);
    await provisionDefaultWorkspace(bob);
    const col = await createCollection(alice.id, ws.id, { name: "API" });
    const folder = await createFolder(alice.id, col.id, { name: "Users" });
    const sub = await createFolder(alice.id, col.id, { name: "Admin", parentFolderId: folder.id });
    const req = await createSavedRequest(alice.id, col.id, {
      name: "List",
      folderId: sub.id,
      draft: draft(),
    });

    const tree = await getWorkspaceTree(alice.id, ws.id);
    expect(tree.collections.map((c) => c.name)).toEqual(["API"]);
    expect(tree.folders.map((f) => f.name).sort()).toEqual(["Admin", "Users"]);
    expect(tree.requests).toEqual([
      expect.objectContaining({ id: req.id, folderId: sub.id, method: "GET" }),
    ]);

    await rejects(getWorkspaceTree(bob.id, ws.id), "NOT_FOUND");
    await rejects(getCollectionDetail(bob.id, col.id), "NOT_FOUND");
    await rejects(getSavedRequest(bob.id, req.id), "NOT_FOUND");
    await rejects(
      updateSavedRequest(bob.id, req.id, { name: "x", expectedVersion: 1 }),
      "NOT_FOUND",
    );
    await rejects(createFolder(bob.id, col.id, { name: "x" }), "NOT_FOUND");
    await rejects(
      moveItem(bob.id, ws.id, {
        kind: "request",
        id: req.id,
        collectionId: col.id,
        folderId: null,
        beforeId: null,
      }),
      "NOT_FOUND",
    );

    // Deleting a folder hides its subtree.
    await deleteFolder(alice.id, folder.id);
    const after = await getWorkspaceTree(alice.id, ws.id);
    expect(after.folders).toEqual([]);
    expect(after.requests).toEqual([]);
    await rejects(getSavedRequest(alice.id, req.id), "NOT_FOUND");
  });

  it("encrypts request auth at rest and detects conflicting saves", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const col = await createCollection(alice.id, ws.id, { name: "C" });
    const saved = await createSavedRequest(alice.id, col.id, {
      name: "R",
      draft: draft({ auth: { type: "bearer", token: "super-secret-token" } }),
    });
    const row = await db.request.findUniqueOrThrow({ where: { id: saved.id } });
    expect(row.authConfigEnc).not.toContain("super-secret-token");
    expect(saved.draft.auth).toEqual({ type: "bearer", token: "super-secret-token" });

    const v2 = await updateSavedRequest(alice.id, saved.id, {
      draft: draft({ url: "https://api.test/v2" }),
      expectedVersion: 1,
    });
    expect(v2.version).toBe(2);
    await rejects(
      updateSavedRequest(alice.id, saved.id, { name: "stale", expectedVersion: 1 }),
      "CONFLICT",
    );
    expect(
      await db.requestVersion.count({ where: { requestId: saved.id } }),
    ).toBeGreaterThanOrEqual(1);
  });

  it("does not persist uploaded file contents", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const col = await createCollection(alice.id, ws.id, { name: "C" });
    const saved = await createSavedRequest(alice.id, col.id, {
      name: "Upload",
      draft: draft({
        method: "POST",
        body: {
          mode: "binary",
          file: { name: "a.bin", contentType: "application/octet-stream", size: 3, base64: "AAAA" },
        },
      }),
    });
    const row = await db.request.findUniqueOrThrow({ where: { id: saved.id } });
    expect(JSON.stringify(row.body)).not.toContain("AAAA");
    expect(saved.draft.body).toEqual({
      mode: "binary",
      file: { name: "a.bin", contentType: "application/octet-stream", size: 3 },
    });
  });

  it("prevents moving a folder into its own subtree and reorders siblings", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const col = await createCollection(alice.id, ws.id, { name: "C" });
    const a = await createFolder(alice.id, col.id, { name: "A" });
    const b = await createFolder(alice.id, col.id, { name: "B", parentFolderId: a.id });
    await rejects(
      moveItem(alice.id, ws.id, {
        kind: "folder",
        id: a.id,
        collectionId: col.id,
        folderId: b.id,
        beforeId: null,
      }),
      "VALIDATION_FAILED",
    );
    await rejects(
      moveItem(alice.id, ws.id, {
        kind: "folder",
        id: a.id,
        collectionId: col.id,
        folderId: a.id,
        beforeId: null,
      }),
      "VALIDATION_FAILED",
    );

    const r1 = await createSavedRequest(alice.id, col.id, { name: "one", draft: draft() });
    const r2 = await createSavedRequest(alice.id, col.id, { name: "two", draft: draft() });
    await moveItem(alice.id, ws.id, {
      kind: "request",
      id: r2.id,
      collectionId: col.id,
      folderId: null,
      beforeId: r1.id,
    });
    const tree = await getWorkspaceTree(alice.id, ws.id);
    expect(tree.requests.filter((r) => r.folderId === null).map((r) => r.name)).toEqual([
      "two",
      "one",
    ]);

    // Move a folder (with contents) to another collection.
    const col2 = await createCollection(alice.id, ws.id, { name: "C2" });
    await createSavedRequest(alice.id, col.id, { name: "inside", folderId: b.id, draft: draft() });
    await moveItem(alice.id, ws.id, {
      kind: "folder",
      id: a.id,
      collectionId: col2.id,
      folderId: null,
      beforeId: null,
    });
    const t2 = await getWorkspaceTree(alice.id, ws.id);
    expect(t2.folders.every((f) => f.collectionId === col2.id)).toBe(true);
    expect(t2.requests.find((r) => r.name === "inside")?.collectionId).toBe(col2.id);
  });

  it("duplicates a collection deeply", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const col = await createCollection(alice.id, ws.id, { name: "Orig" });
    const f = await createFolder(alice.id, col.id, { name: "F" });
    await createSavedRequest(alice.id, col.id, {
      name: "R",
      folderId: f.id,
      draft: draft({ auth: { type: "basic", username: "u", password: "p" } }),
    });
    const dup = await duplicateCollection(alice.id, col.id);
    const tree = await getWorkspaceTree(alice.id, ws.id);
    expect(tree.collections.map((c) => c.name)).toEqual(["Orig", "Orig (copy)"]);
    const copied = tree.requests.find((r) => r.collectionId === dup.id)!;
    expect((await getSavedRequest(alice.id, copied.id)).draft.auth).toEqual({
      type: "basic",
      username: "u",
      password: "p",
    });
  });

  it("resolves inherited auth from the nearest folder, then the collection", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const col = await createCollection(alice.id, ws.id, { name: "C" });
    const outer = await createFolder(alice.id, col.id, { name: "outer" });
    const inner = await createFolder(alice.id, col.id, { name: "inner", parentFolderId: outer.id });
    await updateCollection(alice.id, col.id, {
      auth: { type: "bearer", token: "col" },
      expectedVersion: 1,
    });
    expect((await resolveInheritedAuth(ws.id, col.id, inner.id)).auth).toEqual({
      type: "bearer",
      token: "col",
    });
    await updateFolder(alice.id, outer.id, {
      auth: { type: "apikey", key: "k", value: "v", in: "header" },
      expectedVersion: 1,
    });
    const r = await resolveInheritedAuth(ws.id, col.id, inner.id);
    expect(r.auth).toEqual({ type: "apikey", key: "k", value: "v", in: "header" });
    expect(r.source?.name).toBe("outer");
  });
});

describe("environments and variables", () => {
  it("encrypts secrets, applies precedence and per-user current values", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const envs = await listEnvironments(alice.id, ws.id);
    const globals = envs.find((e) => e.kind === "GLOBALS")!;
    await updateEnvironment(alice.id, globals.id, {
      variables: [
        { key: "host", initialValue: "global.test", isSecret: false, enabled: true },
        { key: "only_global", initialValue: "g", isSecret: false, enabled: true },
      ],
      expectedVersion: globals.version,
    });
    const col = await createCollection(alice.id, ws.id, { name: "C" });
    await updateCollection(alice.id, col.id, {
      variables: [{ key: "host", initialValue: "collection.test", isSecret: false, enabled: true }],
      expectedVersion: 1,
    });
    const env = await createEnvironment(alice.id, ws.id, "Dev");
    const detail = await updateEnvironment(alice.id, env.id, {
      variables: [
        { key: "host", initialValue: "env.test", isSecret: false, enabled: true },
        {
          key: "token",
          initialValue: "tok-PLAINTEXT",
          isSecret: true,
          enabled: true,
          currentValue: "my-own-token",
        },
        { key: "off", initialValue: "x", isSecret: false, enabled: false },
      ],
      expectedVersion: env.version,
    });
    expect(detail.variables.find((v) => v.key === "token")).toMatchObject({
      initialValue: "tok-PLAINTEXT",
      currentValue: "my-own-token",
      redacted: false,
    });

    const raw = await db.environmentVariable.findFirstOrThrow({ where: { key: "token" } });
    expect(raw.initialValue).toBeNull();
    expect(raw.initialValueEnc).not.toContain("tok-PLAINTEXT");
    const cv = await db.variableCurrentValue.findFirstOrThrow({});
    expect(cv.valueEnc).not.toContain("my-own-token");

    const vars = await loadVariables({
      userId: alice.id,
      workspaceId: ws.id,
      collectionId: col.id,
      environmentId: env.id,
      local: { host: "local.test" },
    });
    expect(vars.get("host")?.value).toBe("local.test");
    expect(vars.get("only_global")?.value).toBe("g");
    expect(vars.get("token")).toMatchObject({ value: "my-own-token", secret: true });
    expect(vars.has("off")).toBe(false);

    const noLocal = await loadVariables({
      userId: alice.id,
      workspaceId: ws.id,
      collectionId: col.id,
      environmentId: env.id,
    });
    expect(noLocal.get("host")).toMatchObject({ value: "env.test", scope: "environment" });
    const noEnv = await loadVariables({
      userId: alice.id,
      workspaceId: ws.id,
      collectionId: col.id,
      environmentId: null,
    });
    expect(noEnv.get("host")).toMatchObject({ value: "collection.test", scope: "collection" });
  });

  it("keeps a secret's stored value when the client sends null, and rejects duplicate keys", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const env = await createEnvironment(alice.id, ws.id, "Dev");
    const d1 = await updateEnvironment(alice.id, env.id, {
      variables: [{ key: "s", initialValue: "keep-me", isSecret: true, enabled: true }],
      expectedVersion: 1,
    });
    const id = d1.variables[0]!.id;
    const d2 = await updateEnvironment(alice.id, env.id, {
      variables: [{ id, key: "s", initialValue: null, isSecret: true, enabled: true }],
      expectedVersion: 2,
    });
    expect(d2.variables[0]!.initialValue).toBe("keep-me");
    await rejects(
      updateEnvironment(alice.id, env.id, {
        variables: [
          { key: "a", initialValue: "1", isSecret: false, enabled: true },
          { key: "a", initialValue: "2", isSecret: false, enabled: true },
        ],
        expectedVersion: 3,
      }),
      "VALIDATION_FAILED",
    );
    await rejects(
      updateEnvironment(alice.id, env.id, { name: "x", expectedVersion: 1 }),
      "CONFLICT",
    );
  });

  it("hides secrets and stored credentials from viewers; viewers cannot modify shared resources", async () => {
    const { editor, viewer, ws } = await sharedWorkspace();
    const env = await createEnvironment(editor.id, ws.id, "Prod");
    await updateEnvironment(editor.id, env.id, {
      variables: [
        { key: "api_key", initialValue: "prod-secret", isSecret: true, enabled: true },
        { key: "host", initialValue: "prod.test", isSecret: false, enabled: true },
      ],
      expectedVersion: 1,
    });
    const viewerEnv = await getEnvironmentDetail(viewer.id, env.id);
    expect(viewerEnv.variables.find((v) => v.key === "api_key")).toMatchObject({
      initialValue: null,
      redacted: true,
    });
    expect(viewerEnv.variables.find((v) => v.key === "host")?.initialValue).toBe("prod.test");
    expect(JSON.stringify(viewerEnv)).not.toContain("prod-secret");

    const col = await createCollection(editor.id, ws.id, { name: "Shared" });
    const req = await createSavedRequest(editor.id, col.id, {
      name: "R",
      draft: draft({ auth: { type: "bearer", token: "editor-token" } }),
    });
    const asViewer = await getSavedRequest(viewer.id, req.id);
    expect(asViewer.draft.auth).toEqual({ type: "bearer", token: REDACTED });
    expect(asViewer.authRedacted).toBe(true);

    await rejects(
      updateSavedRequest(viewer.id, req.id, { name: "x", expectedVersion: 1 }),
      "FORBIDDEN",
    );
    await rejects(createCollection(viewer.id, ws.id, { name: "x" }), "FORBIDDEN");
    await rejects(
      updateEnvironment(viewer.id, env.id, { name: "x", expectedVersion: 2 }),
      "FORBIDDEN",
    );

    // A viewer may set their own current value, which only they see.
    const apiKeyId = viewerEnv.variables.find((v) => v.key === "api_key")!.id;
    await updateEnvironment(viewer.id, env.id, {
      variables: viewerEnv.variables.map((v) => ({
        id: v.id,
        key: v.key,
        initialValue: null,
        isSecret: v.isSecret,
        enabled: v.enabled,
        ...(v.id === apiKeyId ? { currentValue: "viewer-own" } : {}),
      })),
      expectedVersion: 2,
    });
    expect(
      (await getEnvironmentDetail(viewer.id, env.id)).variables.find((v) => v.id === apiKeyId)
        ?.currentValue,
    ).toBe("viewer-own");
    expect(
      (await getEnvironmentDetail(editor.id, env.id)).variables.find((v) => v.id === apiKeyId),
    ).toMatchObject({ currentValue: null, initialValue: "prod-secret" });
  });
});

describe("history", () => {
  it("is private per user and encrypted", async () => {
    const { editor, viewer, ws } = await sharedWorkspace();
    await recordHistory({
      workspaceId: ws.id,
      userId: editor.id,
      requestId: null,
      name: "Mine",
      draft: draft({ auth: { type: "bearer", token: "hist-secret" } }),
      method: "GET",
      url: "https://api.test/x",
      status: 200,
      errorCode: null,
      durationMs: 5,
      responseSize: 10,
    });
    const mine = await listHistory(editor.id, ws.id);
    expect(mine).toHaveLength(1);
    expect(await listHistory(viewer.id, ws.id)).toEqual([]);
    await rejects(getHistoryDetail(viewer.id, mine[0]!.id), "NOT_FOUND");
    expect((await getHistoryDetail(editor.id, mine[0]!.id)).draft.auth).toEqual({
      type: "bearer",
      token: "hist-secret",
    });
    const raw = await db.requestHistory.findFirstOrThrow({});
    expect(raw.snapshotEnc).not.toContain("hist-secret");
  });
});
