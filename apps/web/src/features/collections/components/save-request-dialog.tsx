"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { WorkspaceTree } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTabsStore } from "@/features/requests/store/tabs-context";
import { api, useInvalidate, useTree } from "../lib/api";

export function flattenFolders(tree: WorkspaceTree, collectionId: string) {
  const out: { id: string; label: string }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of tree.folders.filter(
      (x) => x.collectionId === collectionId && x.parentFolderId === parent,
    )) {
      out.push({ id: f.id, label: `${"  ".repeat(depth)}${f.name}` });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function SaveRequestDialog({
  tabId,
  open,
  onOpenChange,
}: {
  tabId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const store = useTabsStore();
  const workspaceId = store.getState().workspaceId;
  const { data: tree } = useTree(workspaceId);
  const invalidate = useInvalidate();
  const tab = store.getState().tabs.find((t) => t.id === tabId);
  const [name, setName] = useState(tab?.name ?? "");
  const [collectionId, setCollectionId] = useState<string>("");
  const [folderId, setFolderId] = useState<string>("");
  const [newCollection, setNewCollection] = useState("");
  const [busy, setBusy] = useState(false);
  const folders = useMemo(
    () => (tree && collectionId ? flattenFolders(tree, collectionId) : []),
    [tree, collectionId],
  );
  const effectiveCollection = collectionId || tree?.collections[0]?.id || "";

  async function submit() {
    const t = store.getState().tabs.find((x) => x.id === tabId);
    if (!t) return;
    setBusy(true);
    try {
      let cid = effectiveCollection;
      if (!cid || newCollection.trim()) {
        const created = await api.createCollection(
          workspaceId,
          newCollection.trim() || "My Collection",
        );
        cid = created.collection.id;
      }
      const revision = t.revision;
      const saved = await api.createRequest(cid, {
        name: name.trim() || "Untitled request",
        folderId: folderId || null,
        draft: t.draft,
      });
      store.getState().markSaved(t.id, {
        savedRequestId: saved.id,
        version: saved.version,
        revision,
        name: saved.name,
        collectionId: cid,
      });
      await invalidate.tree(workspaceId);
      toast.success(`Saved "${saved.name}"`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save request</DialogTitle>
          <DialogDescription>
            Choose where to save it. Saved requests auto-save as you edit.
          </DialogDescription>
        </DialogHeader>
        <form
          id="save-request"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="save-name">Name</Label>
            <Input
              id="save-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
            />
          </div>
          {tree && tree.collections.length > 0 && (
            <div className="grid gap-1.5">
              <Label htmlFor="save-collection">Collection</Label>
              <select
                id="save-collection"
                className="h-8 rounded-md border bg-background px-2 text-sm"
                value={effectiveCollection}
                onChange={(e) => {
                  setCollectionId(e.target.value);
                  setFolderId("");
                }}
              >
                {tree.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {folders.length > 0 && !newCollection && (
            <div className="grid gap-1.5">
              <Label htmlFor="save-folder">Folder</Label>
              <select
                id="save-folder"
                className="h-8 rounded-md border bg-background px-2 font-mono text-sm whitespace-pre"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
              >
                <option value="">(collection root)</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="save-new-collection">
              {tree?.collections.length ? "Or create a new collection" : "New collection name"}
            </Label>
            <Input
              id="save-new-collection"
              placeholder="My Collection"
              value={newCollection}
              onChange={(e) => setNewCollection(e.target.value)}
              maxLength={200}
            />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="save-request" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
