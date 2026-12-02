"use client";

import type { InvitationView, OrganizationDetail, OrganizationSummary } from "@post-woman/shared";
import { apiFetch } from "@/lib/api-client";

const enc = encodeURIComponent;
const j = (b: unknown) => ({ body: JSON.stringify(b) });

export const orgApi = {
  list: () =>
    apiFetch<{ organizations: OrganizationSummary[] }>("/api/organizations").then(
      (r) => r.organizations,
    ),
  create: (name: string) =>
    apiFetch<{ organization: { id: string; defaultWorkspaceId: string } }>("/api/organizations", {
      method: "POST",
      ...j({ name }),
    }).then((r) => r.organization),
  get: (id: string) =>
    apiFetch<{ organization: OrganizationDetail }>(`/api/organizations/${enc(id)}`).then(
      (r) => r.organization,
    ),
  update: (id: string, input: { name?: string; logoUrl?: string | null }) =>
    apiFetch(`/api/organizations/${enc(id)}`, { method: "PATCH", ...j(input) }),
  remove: (id: string, confirmName: string) =>
    apiFetch<void>(`/api/organizations/${enc(id)}`, { method: "DELETE", ...j({ confirmName }) }),
  transfer: (id: string, userId: string, confirmName: string) =>
    apiFetch<void>(`/api/organizations/${enc(id)}/transfer`, {
      method: "POST",
      ...j({ userId, confirmName }),
    }),
  setRole: (id: string, userId: string, role: string) =>
    apiFetch<void>(`/api/organizations/${enc(id)}/members/${enc(userId)}`, {
      method: "PATCH",
      ...j({ role }),
    }),
  removeMember: (id: string, userId: string) =>
    apiFetch<void>(`/api/organizations/${enc(id)}/members/${enc(userId)}`, { method: "DELETE" }),
  invitations: (id: string) =>
    apiFetch<{ invitations: InvitationView[] }>(`/api/organizations/${enc(id)}/invitations`).then(
      (r) => r.invitations,
    ),
  invite: (id: string, input: { email: string; role: string; workspaceIds: string[] }) =>
    apiFetch<{
      invitation: InvitationView;
      delivery: "sent" | "not_configured";
      link: string | null;
    }>(`/api/organizations/${enc(id)}/invitations`, { method: "POST", ...j(input) }),
  revoke: (invitationId: string) =>
    apiFetch<void>(`/api/invitations/${enc(invitationId)}`, { method: "DELETE" }),
  createWorkspace: (id: string, name: string) =>
    apiFetch<{ workspace: { id: string } }>(`/api/organizations/${enc(id)}/workspaces`, {
      method: "POST",
      ...j({ name }),
    }).then((r) => r.workspace),
  activity: (id: string) =>
    apiFetch<{
      activity: {
        id: string;
        action: string;
        actorName: string | null;
        workspaceName: string | null;
        createdAt: string;
      }[];
    }>(`/api/organizations/${enc(id)}/activity`).then((r) => r.activity),
};
