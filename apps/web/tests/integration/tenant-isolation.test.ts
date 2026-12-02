import { beforeEach, describe, expect, it } from "vitest";
import { emptyRequestDraft } from "@post-woman/shared";
import {
  createCollection,
  createFolder,
  deleteCollection,
  duplicateCollection,
  getCollectionDetail,
  getFolderDetail,
  getWorkspaceTree,
  moveItem,
  updateCollection,
  updateFolder,
} from "@/server/collections/service";
import {
  clearCookies,
  deleteCookie,
  listCookies,
  persistSetCookies,
} from "@/server/cookies/service";
import {
  createEnvironment,
  deleteEnvironment,
  getEnvironmentDetail,
  listEnvironments,
  updateEnvironment,
} from "@/server/environments/service";
import {
  clearHistory,
  getHistoryDetail,
  listHistory,
  recordHistory,
} from "@/server/history/service";
import { createInvitation, listInvitations } from "@/server/organizations/invitations";
import {
  createOrganization,
  getOrganizationDetail,
  listOrgActivity,
  removeMember,
  updateOrganization,
} from "@/server/organizations/service";
import { listWorkspaceMembers, setWorkspaceMember } from "@/server/organizations/workspace-members";
import { getProxySettings, updateProxySettings } from "@/server/proxy/service";
import {
  createSavedRequest,
  deleteSavedRequest,
  duplicateSavedRequest,
  getSavedRequest,
  updateSavedRequest,
} from "@/server/requests/service";
import {
  currentVersions,
  getRequestVersion,
  listRequestVersions,
  restoreRequestVersion,
} from "@/server/requests/versions";
import { createBackup, previewBackup, restoreBackup } from "@/server/transfer/backup";
import { exportCollection, importNativeCollections } from "@/server/transfer/native";
import { startWebSocketSession } from "@/server/websocket/service";
import { deleteWorkspace, getWorkspaceSummary, updateWorkspace } from "@/server/workspaces/service";
import { listWorkspaceActivity } from "@/server/workspaces/activity";
import { getPrisma } from "@post-woman/database";
import { asCurrent, createUser, resetDatabase } from "./helpers";
import { provisionDefaultWorkspace } from "@/server/workspaces/service";

beforeEach(async () => {
  await resetDatabase();
});

/**
 * Tenant isolation matrix: an authenticated user who is not a member must get NOT_FOUND
 * (never data, never FORBIDDEN that would confirm existence) for every resource of another
 * tenant, across personal and organization workspaces.
 */
describe("tenant isolation matrix", () => {
  it("denies every cross-tenant operation", async () => {
    const alice = await createUser("Alice");
    const mallory = await createUser("Mallory");
    await provisionDefaultWorkspace(mallory);
    const personal = await provisionDefaultWorkspace(alice);
    const org = await createOrganization(alice.id, { name: "Alice Inc" });

    for (const wsId of [personal.id, org.defaultWorkspaceId]) {
      const col = await createCollection(alice.id, wsId, { name: "C" });
      const folder = await createFolder(alice.id, col.id, { name: "F" });
      const req = await createSavedRequest(alice.id, col.id, {
        name: "R",
        draft: { ...emptyRequestDraft(), url: "https://x.test" },
      });
      const env = await createEnvironment(alice.id, wsId, "E");
      await recordHistory({
        workspaceId: wsId,
        userId: alice.id,
        requestId: req.id,
        name: "R",
        draft: emptyRequestDraft(),
        method: "GET",
        url: "https://x.test",
        status: 200,
        errorCode: null,
        durationMs: 1,
        responseSize: 1,
      });
      const hist = (await listHistory(alice.id, wsId))[0]!;
      await persistSetCookies(alice.id, wsId, [
        {
          name: "s",
          value: "v",
          domain: "x.test",
          path: "/",
          expiresAt: null,
          secure: false,
          httpOnly: false,
          sameSite: null,
          hostOnly: true,
        },
      ]);
      const cookie = await getPrisma().cookie.findFirstOrThrow({ where: { workspaceId: wsId } });
      const backup = await createBackup(alice.id, wsId, false);
      const m = mallory.id;

      const attempts: [string, () => Promise<unknown>][] = [
        [
          "workspace summary",
          async () => {
            const s = await getWorkspaceSummary(m, wsId);
            if (s) throw new Error("leak");
            throw Object.assign(new Error(), { code: "NOT_FOUND" });
          },
        ],
        ["update workspace", () => updateWorkspace(m, wsId, { name: "x", expectedVersion: 1 })],
        ["delete workspace", () => deleteWorkspace(m, wsId)],
        ["workspace activity", () => listWorkspaceActivity(m, wsId)],
        ["tree", () => getWorkspaceTree(m, wsId)],
        ["create collection", () => createCollection(m, wsId, { name: "x" })],
        ["collection detail", () => getCollectionDetail(m, col.id)],
        ["update collection", () => updateCollection(m, col.id, { name: "x", expectedVersion: 1 })],
        ["delete collection", () => deleteCollection(m, col.id)],
        ["duplicate collection", () => duplicateCollection(m, col.id)],
        ["export collection", () => exportCollection(m, col.id, false)],
        ["folder detail", () => getFolderDetail(m, folder.id)],
        ["update folder", () => updateFolder(m, folder.id, { name: "x", expectedVersion: 1 })],
        ["create folder", () => createFolder(m, col.id, { name: "x" })],
        ["request", () => getSavedRequest(m, req.id)],
        ["update request", () => updateSavedRequest(m, req.id, { name: "x", expectedVersion: 1 })],
        ["delete request", () => deleteSavedRequest(m, req.id)],
        ["duplicate request", () => duplicateSavedRequest(m, req.id)],
        ["versions", () => listRequestVersions(m, req.id)],
        ["version", () => getRequestVersion(m, req.id, 1)],
        ["restore version", () => restoreRequestVersion(m, req.id, 1, 1)],
        ["current versions", () => currentVersions(m, wsId, [req.id])],
        [
          "move",
          () =>
            moveItem(m, wsId, {
              kind: "request",
              id: req.id,
              collectionId: col.id,
              folderId: null,
              beforeId: null,
            }),
        ],
        ["environments", () => listEnvironments(m, wsId)],
        ["create environment", () => createEnvironment(m, wsId, "x")],
        ["environment detail", () => getEnvironmentDetail(m, env.id)],
        [
          "update environment",
          () => updateEnvironment(m, env.id, { variables: [], expectedVersion: 1 }),
        ],
        ["delete environment", () => deleteEnvironment(m, env.id)],
        ["history", () => listHistory(m, wsId)],
        ["history detail", () => getHistoryDetail(m, hist.id)],
        ["clear history", () => clearHistory(m, wsId)],
        ["cookies", () => listCookies(m, wsId)],
        ["delete cookie", () => deleteCookie(m, cookie.id)],
        ["clear cookies", () => clearCookies(m, wsId)],
        ["proxy", () => getProxySettings(m, wsId)],
        [
          "update proxy",
          () =>
            updateProxySettings(m, wsId, { enabled: false, url: "", username: "", password: null }),
        ],
        ["backup", () => createBackup(m, wsId, false)],
        ["preview restore", () => previewBackup(m, wsId, backup)],
        ["restore", () => restoreBackup(m, wsId, backup, "merge")],
        ["import", () => importNativeCollections(m, wsId, [], "test")],
        ["websocket session", () => startWebSocketSession(m, wsId, "wss://x.test")],
        ["workspace members", () => listWorkspaceMembers(m, wsId)],
      ];
      for (const [label, fn] of attempts) {
        await expect(fn(), label).rejects.toMatchObject({ code: "NOT_FOUND" });
      }
    }

    // Organization-level
    const orgAttempts: [string, () => Promise<unknown>][] = [
      ["org detail", () => getOrganizationDetail(mallory.id, org.id)],
      ["update org", () => updateOrganization(mallory.id, org.id, { name: "x" })],
      ["org activity", () => listOrgActivity(mallory.id, org.id)],
      [
        "invite",
        () =>
          createInvitation(asCurrent(mallory), org.id, {
            email: "m@example.test",
            role: "VIEWER",
            workspaceIds: [],
          }),
      ],
      ["list invitations", () => listInvitations(mallory.id, org.id)],
      ["remove member", () => removeMember(mallory.id, org.id, alice.id)],
      [
        "add workspace member",
        () => setWorkspaceMember(mallory.id, org.defaultWorkspaceId, mallory.id, "VIEWER"),
      ],
    ];
    for (const [label, fn] of orgAttempts) {
      await expect(fn(), label).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });
});
