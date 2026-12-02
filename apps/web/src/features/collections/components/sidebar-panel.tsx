"use client";

import { ImportIcon, PlusIcon, SearchIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { emptyRequestDraft } from "@post-woman/shared";
import { ConfirmDialog, type ConfirmOptions } from "@/components/confirm-dialog";
import { PromptDialog, type PromptOptions } from "@/components/prompt-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EnvironmentSelector } from "@/features/environments/components/environment-selector";
import { HistoryList } from "@/features/history/components/history-list";
import { useTabsStore } from "@/features/requests/store/tabs-context";
import { api, useInvalidate, useTree } from "../lib/api";
import { useOpenSavedRequest } from "../lib/use-open-request";
import { CollectionSettingsDialog } from "./collection-settings-dialog";
import { CollectionsTree, notifyError, type TreeActions } from "./collections-tree";
import { FolderSettingsDialog } from "./folder-settings-dialog";
import { ImportDialog } from "./import-dialog";
import { CollectionRunner, runOrder } from "@/features/testing/components/collection-runner";

export function SidebarPanel({
  workspaceId,
  canWrite,
}: {
  workspaceId: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const store = useTabsStore();
  const { data: tree, isLoading, isError, refetch } = useTree(workspaceId);
  const invalidate = useInvalidate();
  const openSaved = useOpenSavedRequest();
  const [filter, setFilter] = useState("");
  const [section, setSection] = useState("collections");
  const [prompt, setPrompt] = useState<PromptOptions | null>(null);
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  const [collectionSettings, setCollectionSettings] = useState<string | null>(null);
  const [folderSettings, setFolderSettings] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [runTarget, setRunTarget] =
    useState<Parameters<typeof CollectionRunner>[0]["target"]>(null);
  const clientPath = `/w/${workspaceId}`;

  const goToClient = () => {
    if (pathname !== clientPath) router.push(clientPath);
  };
  const refreshTree = () => invalidate.tree(workspaceId);
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await refreshTree();
    } catch (err) {
      notifyError(err);
    }
  };
  const detachRequests = (ids: string[]) => ids.forEach((id) => store.getState().detachSaved(id));
  const requestsUnder = (pred: (r: { collectionId: string; folderId: string | null }) => boolean) =>
    (tree?.requests ?? []).filter(pred).map((r) => r.id);
  const folderDescendants = (folderId: string) => {
    const out = new Set([folderId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of tree?.folders ?? [])
        if (f.parentFolderId && out.has(f.parentFolderId) && !out.has(f.id)) {
          out.add(f.id);
          grew = true;
        }
    }
    return out;
  };

  const actions: TreeActions = {
    openRequest: (id) => {
      goToClient();
      void openSaved(id);
    },
    newRequest: (collectionId, folderId) =>
      void run(async () => {
        const r = await api.createRequest(collectionId, {
          name: "New Request",
          folderId,
          draft: emptyRequestDraft(),
        });
        goToClient();
        await openSaved(r.id);
      }),
    newFolder: (collectionId, parentFolderId) =>
      setPrompt({
        title: "New folder",
        label: "Folder name",
        confirmLabel: "Create",
        onSubmit: (name) => run(() => api.createFolder(collectionId, name, parentFolderId)),
      }),
    renameCollection: (id, current) =>
      setPrompt({
        title: "Rename collection",
        label: "Name",
        initial: current,
        onSubmit: (name) =>
          run(async () => {
            const c = await api.collection(id);
            await api.updateCollection(id, { name, expectedVersion: c.version });
          }),
      }),
    renameFolder: (folder) =>
      setPrompt({
        title: "Rename folder",
        label: "Name",
        initial: folder.name,
        onSubmit: (name) =>
          run(async () => {
            const f = await api.folder(folder.id);
            await api.updateFolder(folder.id, { name, expectedVersion: f.version });
          }),
      }),
    renameRequest: (request) =>
      setPrompt({
        title: "Rename request",
        label: "Name",
        initial: request.name,
        onSubmit: async (name) => {
          const open = store.getState().tabs.find((t) => t.savedRequestId === request.id);
          if (open) {
            store.getState().renameTab(open.id, name); // auto-save persists it
            return;
          }
          await run(async () => {
            const r = await api.request(request.id);
            await api.updateRequest(request.id, { name, expectedVersion: r.version });
          });
        },
      }),
    duplicateCollection: (id) => void run(() => api.duplicateCollection(id)),
    duplicateRequest: (id) =>
      void run(async () => {
        const r = await api.duplicateRequest(id);
        goToClient();
        await openSaved(r.id);
      }),
    deleteCollection: (id, name) =>
      setConfirm({
        title: `Delete collection “${name}”?`,
        description:
          "All folders and requests in it will be deleted for everyone with access to this workspace.",
        confirmLabel: "Delete",
        destructive: true,
        onConfirm: () =>
          run(async () => {
            const affected = requestsUnder((r) => r.collectionId === id);
            await api.deleteCollection(id);
            detachRequests(affected);
          }),
      }),
    deleteFolder: (id, name) =>
      setConfirm({
        title: `Delete folder “${name}”?`,
        description: "All subfolders and requests in it will be deleted.",
        confirmLabel: "Delete",
        destructive: true,
        onConfirm: () =>
          run(async () => {
            const folders = folderDescendants(id);
            const affected = requestsUnder((r) => r.folderId !== null && folders.has(r.folderId));
            await api.deleteFolder(id);
            detachRequests(affected);
          }),
      }),
    deleteRequest: (id, name) =>
      setConfirm({
        title: `Delete request “${name}”?`,
        description: "Open tabs keep the request as an unsaved draft.",
        confirmLabel: "Delete",
        destructive: true,
        onConfirm: () =>
          run(async () => {
            await api.deleteRequest(id);
            detachRequests([id]);
          }),
      }),
    exportCollection: (id, format) => {
      const a = document.createElement("a");
      a.href = `/api/collections/${encodeURIComponent(id)}/export${format === "postman" ? "?format=postman" : ""}`;
      a.download = "";
      a.click();
      toast.info(
        "Exported without secret values. Use workspace Settings → Data to back up with secrets.",
      );
    },
    runCollection: (collectionId, folderId, name) => {
      if (!tree) return;
      setRunTarget({ collectionId, folderId, name, items: runOrder(tree, collectionId, folderId) });
    },
    collectionSettings: (id) => setCollectionSettings(id),
    folderSettings: (id) => setFolderSettings(id),
    move: (input) => void run(() => api.move(workspaceId, input)),
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b p-2">
        <EnvironmentSelector workspaceId={workspaceId} />
      </div>
      <Tabs
        value={section}
        onValueChange={setSection}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <TabsList variant="line" className="h-8 w-full shrink-0 justify-start border-b px-2">
          <TabsTrigger value="collections" className="text-xs">
            Collections
          </TabsTrigger>
          <TabsTrigger value="history" className="text-xs">
            History
          </TabsTrigger>
        </TabsList>
        <TabsContent value="collections" className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-1 p-2">
            <div className="relative flex-1">
              <SearchIcon className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                aria-label="Search collections"
                placeholder="Search"
                className="h-7 w-full rounded-md border bg-background pr-2 pl-7 text-xs outline-none focus:ring-2 focus:ring-ring/40"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
            {canWrite && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="New collection"
                    onClick={() =>
                      setPrompt({
                        title: "New collection",
                        label: "Collection name",
                        confirmLabel: "Create",
                        onSubmit: (name) => run(() => api.createCollection(workspaceId, name)),
                      })
                    }
                  >
                    <PlusIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>New collection</TooltipContent>
              </Tooltip>
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Import"
                  onClick={() => setImportOpen(true)}
                >
                  <ImportIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Import cURL or collection</TooltipContent>
            </Tooltip>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-4">
            {isLoading ? (
              <div className="grid gap-1 px-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-6" />
                ))}
              </div>
            ) : isError ? (
              <div className="grid gap-2 px-3 py-4 text-xs text-destructive">
                Could not load collections.
                <Button variant="outline" size="xs" onClick={() => void refetch()}>
                  Retry
                </Button>
              </div>
            ) : tree ? (
              <CollectionsTree tree={tree} actions={actions} canWrite={canWrite} filter={filter} />
            ) : null}
          </div>
        </TabsContent>
        <TabsContent value="history" className="min-h-0 flex-1 overflow-y-auto py-2">
          <HistoryList workspaceId={workspaceId} active={section === "history"} />
        </TabsContent>
      </Tabs>
      <PromptDialog options={prompt} onClose={() => setPrompt(null)} />
      <ConfirmDialog options={confirm} onClose={() => setConfirm(null)} />
      <CollectionSettingsDialog
        collectionId={collectionSettings}
        workspaceId={workspaceId}
        canWrite={canWrite}
        onClose={() => setCollectionSettings(null)}
      />
      <FolderSettingsDialog
        folderId={folderSettings}
        canWrite={canWrite}
        onClose={() => setFolderSettings(null)}
      />
      <CollectionRunner target={runTarget} onClose={() => setRunTarget(null)} />
      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        workspaceId={workspaceId}
        canWrite={canWrite}
      />
    </div>
  );
}
