import { z } from "zod";
import { emailSchema } from "./auth";

export const ORG_ROLES = ["OWNER", "ADMIN", "EDITOR", "VIEWER"] as const;
export type OrgRoleName = (typeof ORG_ROLES)[number];

export const ORG_ACTIONS = [
  "org:read",
  "org:update",
  "org:delete",
  "org:transfer",
  "org:manage_members",
  "org:create_workspace",
  "org:view_activity",
] as const;
export type OrgAction = (typeof ORG_ACTIONS)[number];

const ORG_MATRIX: Record<OrgRoleName, ReadonlySet<OrgAction>> = {
  OWNER: new Set(ORG_ACTIONS),
  ADMIN: new Set<OrgAction>([
    "org:read",
    "org:update",
    "org:manage_members",
    "org:create_workspace",
    "org:view_activity",
  ]),
  EDITOR: new Set<OrgAction>(["org:read"]),
  VIEWER: new Set<OrgAction>(["org:read"]),
};

export function orgRoleCan(role: OrgRoleName, action: OrgAction): boolean {
  return ORG_MATRIX[role].has(action);
}

export const ORG_ROLE_RANK: Record<OrgRoleName, number> = {
  VIEWER: 0,
  EDITOR: 1,
  ADMIN: 2,
  OWNER: 3,
};

export const orgNameSchema = z.string().trim().min(1, "Name is required").max(100);
export const orgSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, "Use lowercase letters, digits and dashes");

export const createOrganizationInputSchema = z.object({
  name: orgNameSchema,
  slug: orgSlugSchema.optional(),
});

export const updateOrganizationInputSchema = z.object({
  name: orgNameSchema.optional(),
  logoUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((u) => u === "" || /^https:\/\/[^\s]+$/i.test(u), "Logo URL must be an https:// URL")
    .nullable()
    .optional(),
});

/** Roles that can be granted through an invitation (ownership is only transferred). */
export const invitableRoleSchema = z.enum(["ADMIN", "EDITOR", "VIEWER"]);

export const createInvitationInputSchema = z.object({
  email: emailSchema,
  role: invitableRoleSchema,
  workspaceIds: z
    .array(z.string().regex(/^[a-z0-9]{20,32}$/))
    .max(50)
    .default([]),
});

export const updateMemberInputSchema = z.object({ role: invitableRoleSchema });
export const transferOwnershipInputSchema = z.object({
  userId: z.string().min(1).max(64),
  confirmName: z.string(),
});
export const deleteOrganizationInputSchema = z.object({ confirmName: z.string() });

export const workspaceMemberInputSchema = z.object({
  userId: z.string().min(1).max(64),
  role: z.enum(["ADMIN", "EDITOR", "VIEWER"]),
});

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  role: OrgRoleName;
  memberCount: number;
}

export interface OrgMemberView {
  userId: string;
  name: string;
  email: string;
  role: OrgRoleName;
  joinedAt: string;
}

export interface InvitationView {
  id: string;
  email: string;
  role: OrgRoleName;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "REVOKED" | "EXPIRED";
  invitedBy: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface WorkspaceMemberView {
  userId: string;
  name: string;
  email: string;
  orgRole: OrgRoleName;
  workspaceRole: "OWNER" | "ADMIN" | "EDITOR" | "VIEWER" | null;
  effectiveRole: "OWNER" | "ADMIN" | "EDITOR" | "VIEWER" | null;
  implicit: boolean;
}

export interface OrganizationDetail extends OrganizationSummary {
  members: OrgMemberView[];
  workspaces: { id: string; name: string; description: string | null }[];
}

/** What an invitee sees before accepting. */
export interface InvitationPreview {
  organizationName: string;
  role: OrgRoleName;
  email: string;
  invitedBy: string | null;
  expiresAt: string;
  status: InvitationView["status"];
}
