import type {
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
  WorkspaceSummary,
} from "@post-woman/shared";
import { apiFetch } from "@/lib/api-client";

export function createWorkspace(input: CreateWorkspaceInput) {
  return apiFetch<{ workspace: WorkspaceSummary }>("/api/workspaces", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateWorkspace(id: string, input: UpdateWorkspaceInput) {
  return apiFetch<{ workspace: WorkspaceSummary }>(`/api/workspaces/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteWorkspace(id: string) {
  return apiFetch<void>(`/api/workspaces/${encodeURIComponent(id)}`, { method: "DELETE" });
}
