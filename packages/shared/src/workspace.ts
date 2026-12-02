import { z } from "zod";

export const workspaceNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(100, "Name must be at most 100 characters");

export const workspaceDescriptionSchema = z
  .string()
  .trim()
  .max(500, "Description must be at most 500 characters");

export const createWorkspaceInputSchema = z.object({
  name: workspaceNameSchema,
  description: workspaceDescriptionSchema.optional(),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceInputSchema>;

export const updateWorkspaceInputSchema = z
  .object({
    name: workspaceNameSchema.optional(),
    description: workspaceDescriptionSchema.nullable().optional(),
    /** Optimistic concurrency token; see ADR-008. */
    expectedVersion: z.number().int().positive(),
  })
  .refine((v) => v.name !== undefined || v.description !== undefined, {
    message: "Nothing to update",
  });
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceInputSchema>;

export const workspaceIdSchema = z.string().regex(/^[a-z0-9]{20,32}$/, "Invalid workspace id");

export interface WorkspaceSummary {
  id: string;
  name: string;
  description: string | null;
  type: "PERSONAL" | "ORGANIZATION";
  role: "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";
  isDefault: boolean;
  organization: { id: string; name: string } | null;
  version: number;
  updatedAt: string;
}
