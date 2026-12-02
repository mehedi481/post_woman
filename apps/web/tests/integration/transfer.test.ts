import { beforeEach, describe, expect, it } from "vitest";
import { emptyRequestDraft } from "@post-woman/shared";
import {
  createCollection,
  createFolder,
  getWorkspaceTree,
  updateCollection,
  updateFolder,
} from "@/server/collections/service";
import { createSavedRequest, getSavedRequest } from "@/server/requests/service";
import { detectImport } from "@/server/transfer/detect";
import { exportCollection, importNativeCollections } from "@/server/transfer/native";
import { provisionDefaultWorkspace } from "@/server/workspaces/service";
import { createUser, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
});

describe("native import/export", () => {
  it("round-trips structure and omits secrets unless requested", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    const col = await createCollection(alice.id, ws.id, { name: "Export me" });
    await updateCollection(alice.id, col.id, {
      auth: { type: "bearer", token: "col-secret" },
      variables: [
        { key: "base", initialValue: "https://api.test", isSecret: false, enabled: true },
        { key: "key", initialValue: "var-secret", isSecret: true, enabled: true },
      ],
      expectedVersion: 1,
    });
    const f = await createFolder(alice.id, col.id, { name: "Users" });
    await updateFolder(alice.id, f.id, {
      auth: { type: "basic", username: "u", password: "folder-secret" },
      expectedVersion: 1,
    });
    await createSavedRequest(alice.id, col.id, {
      name: "Get user",
      folderId: f.id,
      draft: {
        ...emptyRequestDraft(),
        url: "{{base}}/users/1",
        auth: { type: "apikey", key: "X-K", value: "req-secret", in: "header" },
      },
    });

    const plain = await exportCollection(alice.id, col.id, false);
    const text = JSON.stringify(plain);
    for (const s of ["col-secret", "var-secret", "folder-secret", "req-secret"])
      expect(text).not.toContain(s);
    expect(plain.secretsIncluded).toBe(false);
    expect(plain.collection.items[0]).toMatchObject({ type: "folder", name: "Users" });

    const full = await exportCollection(alice.id, col.id, true);
    expect(JSON.stringify(full)).toContain("req-secret");

    const detected = detectImport(JSON.parse(JSON.stringify(full)));
    const [newId] = await importNativeCollections(
      alice.id,
      ws.id,
      detected.collections,
      detected.source,
    );
    const tree = await getWorkspaceTree(alice.id, ws.id);
    const imported = tree.requests.find((r) => r.collectionId === newId)!;
    expect(imported.name).toBe("Get user");
    const saved = await getSavedRequest(alice.id, imported.id);
    expect(saved.draft.url).toBe("{{base}}/users/1");
    expect(saved.draft.auth).toEqual({
      type: "apikey",
      key: "X-K",
      value: "req-secret",
      in: "header",
    });
  });

  it("rejects malformed and unknown files without writing anything", async () => {
    const alice = await createUser();
    const ws = await provisionDefaultWorkspace(alice);
    expect(() => detectImport({ hello: "world" })).toThrow(/Unrecognized/);
    expect(() => detectImport({ format: "post_woman/collection", version: 99 })).toThrow(
      /invalid or from an unsupported version/,
    );
    expect(() => detectImport("nope")).toThrow(/JSON object/);
    expect((await getWorkspaceTree(alice.id, ws.id)).collections).toEqual([]);
  });
});
