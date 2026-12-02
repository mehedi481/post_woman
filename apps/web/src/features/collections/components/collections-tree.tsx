"use client";

import {
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  FilePlusIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  LayersIcon,
  PencilIcon,
  PlayIcon,
  SettingsIcon,
  Trash2Icon,
} from "lucide-react";
import { useMemo, useState, type DragEvent } from "react";
import { toast } from "sonner";
import type { TreeFolder, TreeRequest, WorkspaceTree } from "@post-woman/shared";
import { cn } from "@/lib/utils";
import { MethodBadge } from "@/features/requests/components/method-badge";
import { useTabs } from "@/features/requests/store/tabs-context";
import { ItemMenu, type MenuEntry } from "./item-menu";

export interface TreeActions {
  openRequest: (id: string) => void;
  newRequest: (collectionId: string, folderId: string | null) => void;
  newFolder: (collectionId: string, parentFolderId: string | null) => void;
  renameCollection: (id: string, name: string) => void;
  renameFolder: (folder: TreeFolder) => void;
  renameRequest: (request: TreeRequest) => void;
  duplicateCollection: (id: string) => void;
  duplicateRequest: (id: string) => void;
  deleteCollection: (id: string, name: string) => void;
  deleteFolder: (id: string, name: string) => void;
  deleteRequest: (id: string, name: string) => void;
  exportCollection: (id: string, format: "native" | "postman") => void;
  runCollection: (collectionId: string, folderId: string | null, name: string) => void;
  collectionSettings: (id: string) => void;
  folderSettings: (id: string) => void;
  move: (input: {
    kind: "request" | "folder";
    id: string;
    collectionId: string;
    folderId: string | null;
    beforeId: string | null;
  }) => void;
}

type DragData = { kind: "request" | "folder"; id: string };
const DND_TYPE = "application/x-post-woman-item";

function readDrag(e: DragEvent): DragData | null {
  try {
    const raw = e.dataTransfer.getData(DND_TYPE);
    return raw ? (JSON.parse(raw) as DragData) : null;
  } catch {
    return null;
  }
}

const rowBase =
  "group/row flex h-7 w-full items-center gap-1 rounded-md pr-1 text-left text-[13px] outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/50";

export function CollectionsTree({
  tree,
  actions,
  canWrite,
  filter,
}: {
  tree: WorkspaceTree;
  actions: TreeActions;
  canWrite: boolean;
  filter: string;
}) {
  const activeSavedId = useTabs(
    (s) => s.tabs.find((t) => t.id === s.activeTabId)?.savedRequestId ?? null,
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // Search: keep matching requests/folders plus their ancestors.
  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return null;
    const folderById = new Map(tree.folders.map((f) => [f.id, f]));
    const keep = new Set<string>();
    const addAncestors = (folderId: string | null, collectionId: string) => {
      keep.add(collectionId);
      let p = folderId;
      while (p) {
        keep.add(p);
        p = folderById.get(p)?.parentFolderId ?? null;
      }
    };
    for (const r of tree.requests)
      if (r.name.toLowerCase().includes(q) || r.method.toLowerCase() === q) {
        keep.add(r.id);
        addAncestors(r.folderId, r.collectionId);
      }
    for (const f of tree.folders)
      if (f.name.toLowerCase().includes(q)) addAncestors(f.id, f.collectionId);
    for (const c of tree.collections) if (c.name.toLowerCase().includes(q)) keep.add(c.id);
    return keep;
  }, [filter, tree]);
  const isVisible = (id: string) => !visible || visible.has(id);
  const isOpen = (id: string) => (visible ? true : !collapsed.has(id));

  const dropProps = (key: string, onDrop: (d: DragData) => void) =>
    canWrite
      ? {
          onDragOver: (e: DragEvent) => {
            if (!e.dataTransfer.types.includes(DND_TYPE)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setDropTarget(key);
          },
          onDragLeave: () => setDropTarget((t) => (t === key ? null : t)),
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setDropTarget(null);
            const d = readDrag(e);
            if (d) onDrop(d);
          },
        }
      : {};
  const dragProps = (data: DragData) =>
    canWrite
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.setData(DND_TYPE, JSON.stringify(data));
            e.dataTransfer.effectAllowed = "move";
          },
        }
      : {};

  const renderRequests = (collectionId: string, folderId: string | null, depth: number) =>
    tree.requests
      .filter((r) => r.collectionId === collectionId && r.folderId === folderId && isVisible(r.id))
      .map((r) => {
        const entries: MenuEntry[] = canWrite
          ? [
              { label: "Rename", icon: PencilIcon, onSelect: () => actions.renameRequest(r) },
              {
                label: "Duplicate",
                icon: CopyIcon,
                onSelect: () => actions.duplicateRequest(r.id),
              },
              "separator",
              {
                label: "Delete",
                icon: Trash2Icon,
                destructive: true,
                onSelect: () => actions.deleteRequest(r.id, r.name),
              },
            ]
          : [];
        return (
          <li key={r.id} role="treeitem" aria-selected={activeSavedId === r.id}>
            <ItemMenu entries={entries} label={r.name}>
              {(menu) => (
                <div
                  className={cn(
                    rowBase,
                    activeSavedId === r.id && "bg-sidebar-accent",
                    dropTarget === `r:${r.id}` && "shadow-[inset_0_2px_0_var(--primary)]",
                  )}
                  style={{ paddingLeft: 8 + depth * 14 + 14 }}
                  {...dragProps({ kind: "request", id: r.id })}
                  {...dropProps(`r:${r.id}`, (d) => {
                    if (d.kind === "request" && d.id !== r.id)
                      actions.move({
                        kind: "request",
                        id: d.id,
                        collectionId,
                        folderId,
                        beforeId: r.id,
                      });
                  })}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1 text-left outline-none"
                    onClick={() => actions.openRequest(r.id)}
                    title={r.name}
                  >
                    <MethodBadge method={r.method} />
                    <span className="truncate">{r.name}</span>
                  </button>
                  {menu}
                </div>
              )}
            </ItemMenu>
          </li>
        );
      });

  const renderFolders = (
    collectionId: string,
    parentId: string | null,
    depth: number,
  ): React.ReactNode =>
    tree.folders
      .filter(
        (f) => f.collectionId === collectionId && f.parentFolderId === parentId && isVisible(f.id),
      )
      .map((f) => {
        const open = isOpen(f.id);
        const entries: MenuEntry[] = canWrite
          ? [
              {
                label: "Add request",
                icon: FilePlusIcon,
                onSelect: () => actions.newRequest(collectionId, f.id),
              },
              {
                label: "Add folder",
                icon: FolderPlusIcon,
                onSelect: () => actions.newFolder(collectionId, f.id),
              },
              { label: "Rename", icon: PencilIcon, onSelect: () => actions.renameFolder(f) },
              {
                label: "Settings…",
                icon: SettingsIcon,
                onSelect: () => actions.folderSettings(f.id),
              },
              {
                label: "Run folder",
                icon: PlayIcon,
                onSelect: () => actions.runCollection(collectionId, f.id, f.name),
              },
              "separator",
              {
                label: "Delete",
                icon: Trash2Icon,
                destructive: true,
                onSelect: () => actions.deleteFolder(f.id, f.name),
              },
            ]
          : [
              {
                label: "View settings",
                icon: SettingsIcon,
                onSelect: () => actions.folderSettings(f.id),
              },
              {
                label: "Run folder",
                icon: PlayIcon,
                onSelect: () => actions.runCollection(collectionId, f.id, f.name),
              },
            ];
        return (
          <li key={f.id} role="treeitem" aria-expanded={open} aria-selected={false}>
            <ItemMenu entries={entries} label={f.name}>
              {(menu) => (
                <div
                  className={cn(
                    rowBase,
                    dropTarget === `f:${f.id}` && "bg-primary/15 ring-1 ring-primary/50",
                  )}
                  style={{ paddingLeft: 8 + depth * 14 }}
                  {...dragProps({ kind: "folder", id: f.id })}
                  {...dropProps(`f:${f.id}`, (d) => {
                    if (d.id !== f.id)
                      actions.move({
                        kind: d.kind,
                        id: d.id,
                        collectionId,
                        folderId: f.id,
                        beforeId: null,
                      });
                  })}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1 text-left outline-none"
                    onClick={() => toggle(f.id)}
                    aria-label={`${open ? "Collapse" : "Expand"} folder ${f.name}`}
                  >
                    <ChevronRightIcon
                      className={cn(
                        "size-3.5 shrink-0 text-muted-foreground transition-transform",
                        open && "rotate-90",
                      )}
                    />
                    {open ? (
                      <FolderOpenIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <FolderIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate">{f.name}</span>
                  </button>
                  {menu}
                </div>
              )}
            </ItemMenu>
            {open && (
              <ul role="group">
                {renderFolders(collectionId, f.id, depth + 1)}
                {renderRequests(collectionId, f.id, depth + 1)}
              </ul>
            )}
          </li>
        );
      });

  const collections = tree.collections.filter((c) => isVisible(c.id));
  if (collections.length === 0) {
    return (
      <p className="px-3 py-4 text-xs text-muted-foreground">
        {filter ? "No matches." : "No collections yet."}
      </p>
    );
  }

  return (
    <ul role="tree" aria-label="Collections" className="grid gap-px px-1.5">
      {collections.map((c) => {
        const open = isOpen(c.id);
        const entries: MenuEntry[] = [
          ...(canWrite
            ? ([
                {
                  label: "Add request",
                  icon: FilePlusIcon,
                  onSelect: () => actions.newRequest(c.id, null),
                },
                {
                  label: "Add folder",
                  icon: FolderPlusIcon,
                  onSelect: () => actions.newFolder(c.id, null),
                },
                {
                  label: "Rename",
                  icon: PencilIcon,
                  onSelect: () => actions.renameCollection(c.id, c.name),
                },
                {
                  label: "Duplicate",
                  icon: CopyIcon,
                  onSelect: () => actions.duplicateCollection(c.id),
                },
              ] satisfies MenuEntry[])
            : []),
          {
            label: canWrite ? "Settings…" : "View settings",
            icon: SettingsIcon,
            onSelect: () => actions.collectionSettings(c.id),
          },
          {
            label: "Run collection",
            icon: PlayIcon,
            onSelect: () => actions.runCollection(c.id, null, c.name),
          },
          {
            label: "Export",
            icon: DownloadIcon,
            onSelect: () => actions.exportCollection(c.id, "native"),
          },
          {
            label: "Export as Postman",
            icon: DownloadIcon,
            onSelect: () => actions.exportCollection(c.id, "postman"),
          },
          ...(canWrite
            ? ([
                "separator",
                {
                  label: "Delete",
                  icon: Trash2Icon,
                  destructive: true,
                  onSelect: () => actions.deleteCollection(c.id, c.name),
                },
              ] satisfies MenuEntry[])
            : []),
        ];
        return (
          <li key={c.id} role="treeitem" aria-expanded={open} aria-selected={false}>
            <ItemMenu entries={entries} label={c.name}>
              {(menu) => (
                <div
                  className={cn(
                    rowBase,
                    "font-medium",
                    dropTarget === `c:${c.id}` && "bg-primary/15 ring-1 ring-primary/50",
                  )}
                  style={{ paddingLeft: 4 }}
                  {...dropProps(`c:${c.id}`, (d) =>
                    actions.move({
                      kind: d.kind,
                      id: d.id,
                      collectionId: c.id,
                      folderId: null,
                      beforeId: null,
                    }),
                  )}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1 text-left outline-none"
                    onClick={() => toggle(c.id)}
                    aria-label={`${open ? "Collapse" : "Expand"} collection ${c.name}`}
                  >
                    <ChevronRightIcon
                      className={cn(
                        "size-3.5 shrink-0 text-muted-foreground transition-transform",
                        open && "rotate-90",
                      )}
                    />
                    <LayersIcon className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate">{c.name}</span>
                  </button>
                  {menu}
                </div>
              )}
            </ItemMenu>
            {open && (
              <ul role="group">
                {renderFolders(c.id, null, 1)}
                {renderRequests(c.id, null, 1)}
                {!tree.folders.some((f) => f.collectionId === c.id) &&
                  !tree.requests.some((r) => r.collectionId === c.id) && (
                    <li className="py-1 pl-9 text-xs text-muted-foreground">
                      Empty.{" "}
                      {canWrite && (
                        <button
                          type="button"
                          className="underline-offset-2 hover:underline"
                          onClick={() => actions.newRequest(c.id, null)}
                        >
                          Add a request
                        </button>
                      )}
                    </li>
                  )}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function notifyError(err: unknown) {
  toast.error(err instanceof Error ? err.message : "Something went wrong");
}
