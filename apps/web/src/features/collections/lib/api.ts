"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CollectionDetail,
  EnvironmentDetail,
  EnvironmentSummary,
  FolderDetail,
  HistoryDetail,
  HistoryEntry,
  MoveInput,
  RequestDraft,
  SavedRequest,
  UpdateCollectionInput,
  UpdateEnvironmentInput,
  UpdateFolderInput,
  WorkspaceTree,
} from "@post-woman/shared";
import { apiFetch } from "@/lib/api-client";

const enc = encodeURIComponent;
const json = (body: unknown) => ({ body: JSON.stringify(body) });

export const keys = {
  tree: (wid: string) => ["tree", wid] as const,
  environments: (wid: string) => ["environments", wid] as const,
  environment: (id: string) => ["environment", id] as const,
  collection: (id: string) => ["collection", id] as const,
  folder: (id: string) => ["folder", id] as const,
  history: (wid: string) => ["history", wid] as const,
};

export const api = {
  tree: (wid: string) => apiFetch<WorkspaceTree>(`/api/workspaces/${enc(wid)}/collections`),
  createCollection: (wid: string, name: string) =>
    apiFetch<{ collection: { id: string } }>(`/api/workspaces/${enc(wid)}/collections`, {
      method: "POST",
      ...json({ name }),
    }),
  collection: (id: string) =>
    apiFetch<{ collection: CollectionDetail }>(`/api/collections/${enc(id)}`).then(
      (r) => r.collection,
    ),
  updateCollection: (id: string, input: UpdateCollectionInput) =>
    apiFetch<{ collection: CollectionDetail }>(`/api/collections/${enc(id)}`, {
      method: "PATCH",
      ...json(input),
    }).then((r) => r.collection),
  deleteCollection: (id: string) =>
    apiFetch<void>(`/api/collections/${enc(id)}`, { method: "DELETE" }),
  duplicateCollection: (id: string) =>
    apiFetch<{ collection: { id: string } }>(`/api/collections/${enc(id)}/duplicate`, {
      method: "POST",
    }),
  createFolder: (collectionId: string, name: string, parentFolderId: string | null) =>
    apiFetch<{ folder: { id: string } }>(`/api/collections/${enc(collectionId)}/folders`, {
      method: "POST",
      ...json({ name, parentFolderId }),
    }),
  folder: (id: string) =>
    apiFetch<{ folder: FolderDetail }>(`/api/folders/${enc(id)}`).then((r) => r.folder),
  updateFolder: (id: string, input: UpdateFolderInput) =>
    apiFetch<{ folder: FolderDetail }>(`/api/folders/${enc(id)}`, {
      method: "PATCH",
      ...json(input),
    }).then((r) => r.folder),
  deleteFolder: (id: string) => apiFetch<void>(`/api/folders/${enc(id)}`, { method: "DELETE" }),
  request: (id: string) =>
    apiFetch<{ request: SavedRequest }>(`/api/requests/${enc(id)}`).then((r) => r.request),
  createRequest: (
    collectionId: string,
    input: { name: string; folderId: string | null; draft: RequestDraft },
  ) =>
    apiFetch<{ request: SavedRequest }>(`/api/collections/${enc(collectionId)}/requests`, {
      method: "POST",
      ...json(input),
    }).then((r) => r.request),
  updateRequest: (
    id: string,
    input: { name?: string; draft?: RequestDraft; expectedVersion: number },
  ) =>
    apiFetch<{ request: SavedRequest }>(`/api/requests/${enc(id)}`, {
      method: "PATCH",
      ...json(input),
    }).then((r) => r.request),
  deleteRequest: (id: string) => apiFetch<void>(`/api/requests/${enc(id)}`, { method: "DELETE" }),
  duplicateRequest: (id: string) =>
    apiFetch<{ request: SavedRequest }>(`/api/requests/${enc(id)}/duplicate`, {
      method: "POST",
    }).then((r) => r.request),
  move: (wid: string, input: MoveInput) =>
    apiFetch<void>(`/api/workspaces/${enc(wid)}/tree/move`, { method: "POST", ...json(input) }),
  environments: (wid: string) =>
    apiFetch<{ environments: EnvironmentSummary[] }>(
      `/api/workspaces/${enc(wid)}/environments`,
    ).then((r) => r.environments),
  createEnvironment: (wid: string, name: string) =>
    apiFetch<{ environment: EnvironmentSummary }>(`/api/workspaces/${enc(wid)}/environments`, {
      method: "POST",
      ...json({ name }),
    }).then((r) => r.environment),
  environment: (id: string) =>
    apiFetch<{ environment: EnvironmentDetail }>(`/api/environments/${enc(id)}`).then(
      (r) => r.environment,
    ),
  updateEnvironment: (id: string, input: UpdateEnvironmentInput) =>
    apiFetch<{ environment: EnvironmentDetail }>(`/api/environments/${enc(id)}`, {
      method: "PATCH",
      ...json(input),
    }).then((r) => r.environment),
  deleteEnvironment: (id: string) =>
    apiFetch<void>(`/api/environments/${enc(id)}`, { method: "DELETE" }),
  history: (wid: string) =>
    apiFetch<{ history: HistoryEntry[] }>(`/api/workspaces/${enc(wid)}/history`).then(
      (r) => r.history,
    ),
  historyEntry: (id: string) =>
    apiFetch<{ entry: HistoryDetail }>(`/api/history/${enc(id)}`).then((r) => r.entry),
  clearHistory: (wid: string) =>
    apiFetch<void>(`/api/workspaces/${enc(wid)}/history`, { method: "DELETE" }),
  importData: (wid: string, data: unknown) =>
    apiFetch<{ collectionIds: string[]; source: string; warnings: string[] }>(
      `/api/workspaces/${enc(wid)}/import`,
      { method: "POST", ...json({ data }) },
    ),
};

export function useTree(wid: string) {
  return useQuery({ queryKey: keys.tree(wid), queryFn: () => api.tree(wid) });
}

export function useEnvironments(wid: string) {
  return useQuery({ queryKey: keys.environments(wid), queryFn: () => api.environments(wid) });
}

export function useHistory(wid: string, enabled: boolean) {
  return useQuery({ queryKey: keys.history(wid), queryFn: () => api.history(wid), enabled });
}

export function useInvalidate() {
  const qc = useQueryClient();
  return {
    tree: (wid: string) => qc.invalidateQueries({ queryKey: keys.tree(wid) }),
    environments: (wid: string) => qc.invalidateQueries({ queryKey: keys.environments(wid) }),
    history: (wid: string) => qc.invalidateQueries({ queryKey: keys.history(wid) }),
  };
}
