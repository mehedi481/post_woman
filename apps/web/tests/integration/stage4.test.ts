import { beforeEach, describe, expect, it } from "vitest";
import { getPrisma } from "@post-woman/database";
import { emptyRequestDraft } from "@post-woman/shared";
import { createCollection, getWorkspaceTree, updateCollection } from "@/server/collections/service";
import {
  clearCookies,
  listCookies,
  loadJar,
  persistSetCookies,
  saveCookie,
} from "@/server/cookies/service";
import {
  createEnvironment,
  getEnvironmentDetail,
  listEnvironments,
  updateEnvironment,
} from "@/server/environments/service";
import { loadVariableContext } from "@/server/execution/context";
import { persistVariableChanges } from "@/server/execution/scripts";
import {
  getProxySettings,
  loadProxyForExecution,
  updateProxySettings,
} from "@/server/proxy/service";
import { createSavedRequest } from "@/server/requests/service";
import { createBackup, previewBackup, restoreBackup } from "@/server/transfer/backup";
import { detectImport } from "@/server/transfer/detect";
import { importNativeCollections } from "@/server/transfer/native";
import "@/server/transfer/register";
import { createPersonalWorkspace, provisionDefaultWorkspace } from "@/server/workspaces/service";
import { createUser, resetDatabase } from "./helpers";

const db = getPrisma();
beforeEach(async () => {
  await resetDatabase();
});

describe("backup and restore", () => {
  it("exports everything, previews without writing, and restores (merge and confirmed replace)", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const col = await createCollection(alice.id, ws.id, { name: "Orders" });
    await updateCollection(alice.id, col.id, {
      scripts: { preRequest: "pw.variables.set('a','1')", test: "" },
      expectedVersion: 1,
    });
    await createSavedRequest(alice.id, col.id, {
      name: "List",
      draft: {
        ...emptyRequestDraft(),
        url: "{{base}}/orders",
        auth: { type: "bearer", token: "tok-secret" },
      },
    });
    const env = await createEnvironment(alice.id, ws.id, "Prod");
    await updateEnvironment(alice.id, env.id, {
      variables: [
        { key: "base", initialValue: "https://prod.test", isSecret: false, enabled: true },
        { key: "pw", initialValue: "env-secret", isSecret: true, enabled: true },
      ],
      expectedVersion: 1,
    });

    const backup = await createBackup(alice.id, ws.id, false);
    const text = JSON.stringify(backup);
    expect(text).not.toContain("tok-secret");
    expect(text).not.toContain("env-secret");
    expect(backup.collections[0]!.scripts?.preRequest).toContain("pw.variables.set");
    expect(backup.environments.map((e) => e.name)).toEqual(["Globals", "Prod"]);

    const target = await createPersonalWorkspace(alice.id, { name: "Restore target" });
    const preview = await previewBackup(alice.id, target.id, backup);
    expect(preview.collections).toEqual([{ name: "Orders", requests: 1, folders: 0 }]);
    expect((await getWorkspaceTree(alice.id, target.id)).collections).toEqual([]);

    await restoreBackup(alice.id, target.id, backup, "merge");
    await restoreBackup(alice.id, target.id, backup, "merge");
    expect((await getWorkspaceTree(alice.id, target.id)).collections.map((c) => c.name)).toEqual([
      "Orders",
      "Orders",
    ]);

    await expect(
      restoreBackup(alice.id, target.id, backup, "replace", "wrong"),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await restoreBackup(alice.id, target.id, backup, "replace", "Restore target");
    expect((await getWorkspaceTree(alice.id, target.id)).collections.map((c) => c.name)).toEqual([
      "Orders",
    ]);
    const envs = await listEnvironments(alice.id, target.id);
    expect(envs.filter((e) => e.kind === "STANDARD").map((e) => e.name)).toEqual(["Prod"]);
  });

  it("rejects incompatible versions and foreign workspaces", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    await provisionDefaultWorkspace(bob);
    const backup = await createBackup(alice.id, ws.id, false);
    await expect(previewBackup(alice.id, ws.id, { ...backup, version: 99 })).rejects.toThrow(
      /version 99 is not supported/,
    );
    await expect(previewBackup(alice.id, ws.id, { hello: 1 })).rejects.toThrow(
      /not a POST_WOMAN backup/,
    );
    await expect(createBackup(bob.id, ws.id, false)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(restoreBackup(bob.id, ws.id, backup, "merge")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("Postman import", () => {
  it("imports a Postman collection through the import pipeline", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const detected = detectImport({
      info: {
        name: "PM",
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      },
      item: [
        { name: "F", item: [{ name: "Get", request: { method: "GET", url: "https://x.test/a" } }] },
      ],
    });
    expect(detected.source).toBe("postman");
    await importNativeCollections(alice.id, ws.id, detected.collections, detected.source);
    const tree = await getWorkspaceTree(alice.id, ws.id);
    expect(tree.folders.map((f) => f.name)).toEqual(["F"]);
    expect(tree.requests.map((r) => r.name)).toEqual(["Get"]);
  });
});

describe("cookies", () => {
  it("keeps jars per user and workspace and encrypts values", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const other = await createPersonalWorkspace(alice.id, { name: "Other" });
    await provisionDefaultWorkspace(bob);
    await persistSetCookies(alice.id, ws.id, [
      {
        name: "sid",
        value: "cookie-secret",
        domain: "api.test",
        path: "/",
        expiresAt: null,
        secure: false,
        httpOnly: true,
        sameSite: null,
        hostOnly: true,
      },
    ]);
    expect((await loadJar(alice.id, ws.id)).map((c) => c.value)).toEqual(["cookie-secret"]);
    expect(await loadJar(alice.id, other.id)).toEqual([]);
    expect(await loadJar(bob.id, ws.id)).toEqual([]);
    await expect(listCookies(bob.id, ws.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const raw = await db.cookie.findFirstOrThrow({});
    expect(raw.valueEnc).not.toContain("cookie-secret");

    // Same name/domain/path replaces; expired deletes.
    await persistSetCookies(alice.id, ws.id, [
      {
        name: "sid",
        value: "v2",
        domain: "api.test",
        path: "/",
        expiresAt: null,
        secure: false,
        httpOnly: true,
        sameSite: null,
        hostOnly: true,
      },
    ]);
    expect((await listCookies(alice.id, ws.id)).map((c) => c.value)).toEqual(["v2"]);
    await persistSetCookies(alice.id, ws.id, [
      {
        name: "sid",
        value: "",
        domain: "api.test",
        path: "/",
        expiresAt: new Date(0).toISOString(),
        secure: false,
        httpOnly: true,
        sameSite: null,
        hostOnly: true,
      },
    ]);
    expect(await listCookies(alice.id, ws.id)).toEqual([]);

    await saveCookie(alice.id, ws.id, {
      name: "a",
      value: "1",
      domain: ".example.test",
      path: "/",
      expiresAt: null,
      secure: false,
      httpOnly: false,
      sameSite: null,
      hostOnly: true,
    });
    expect((await listCookies(alice.id, ws.id))[0]).toMatchObject({
      domain: "example.test",
      hostOnly: false,
    });
    await clearCookies(alice.id, ws.id);
    expect(await listCookies(alice.id, ws.id)).toEqual([]);
  });
});

describe("proxy settings", () => {
  it("encrypts the password and never returns it", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const view = await updateProxySettings(alice.id, ws.id, {
      enabled: true,
      url: "http://proxy.test:8080",
      username: "u",
      password: "proxy-secret",
    });
    expect(view).toEqual({
      enabled: true,
      url: "http://proxy.test:8080",
      username: "u",
      hasPassword: true,
    });
    expect(JSON.stringify(await getProxySettings(alice.id, ws.id))).not.toContain("proxy-secret");
    const row = await db.workspace.findUniqueOrThrow({ where: { id: ws.id } });
    expect(JSON.stringify(row.settings)).not.toContain("proxy-secret");
    expect(await loadProxyForExecution(ws.id)).toEqual({
      url: "http://proxy.test:8080",
      username: "u",
      password: "proxy-secret",
    });
    await updateProxySettings(alice.id, ws.id, {
      enabled: true,
      url: "http://proxy.test:8080",
      username: "u",
      password: null,
    });
    expect((await loadProxyForExecution(ws.id))?.password).toBe("proxy-secret");
    await updateProxySettings(alice.id, ws.id, {
      enabled: false,
      url: "http://proxy.test:8080",
      username: "u",
      password: null,
    });
    expect(await loadProxyForExecution(ws.id)).toBeNull();
  });
});

describe("script variable persistence", () => {
  it("stores current values privately and respects write access", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const env = await createEnvironment(alice.id, ws.id, "Dev");
    await updateEnvironment(alice.id, env.id, {
      variables: [{ key: "token", initialValue: "init", isSecret: false, enabled: true }],
      expectedVersion: 1,
    });
    const ctx = await loadVariableContext({
      userId: alice.id,
      workspaceId: ws.id,
      collectionId: null,
      environmentId: env.id,
    });
    const warnings = await persistVariableChanges(
      [
        { scope: "environment", key: "token", value: "from-script" },
        { scope: "environment", key: "newvar", value: "created" },
        { scope: "collection", key: "x", value: "1" },
        { scope: "local", key: "tmp", value: "t" },
      ],
      ctx,
      { userId: alice.id, workspaceId: ws.id, canWriteShared: true },
    );
    expect(warnings).toEqual([
      'The request is not in a collection; "x" was only set for this run.',
    ]);
    const detail = await getEnvironmentDetail(alice.id, env.id);
    expect(detail.variables.find((v) => v.key === "token")).toMatchObject({
      initialValue: "init",
      currentValue: "from-script",
    });
    expect(detail.variables.find((v) => v.key === "newvar")?.currentValue).toBe("created");
    expect(ctx.layers.local?.tmp?.value).toBe("t");

    const noWrite = await persistVariableChanges(
      [{ scope: "environment", key: "another", value: "v" }],
      ctx,
      { userId: alice.id, workspaceId: ws.id, canWriteShared: false },
    );
    expect(noWrite[0]).toMatch(/can't create the shared variable "another"/);
  });
});
