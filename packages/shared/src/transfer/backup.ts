import { z } from "zod";
import { nativeCollectionSchema, nativeVariableSchema } from "./native";

/** Full workspace backup, documented in docs/features/import-export.md. */
export const BACKUP_FORMAT = "post_woman/backup";
export const BACKUP_VERSION = 1;

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int(),
  exportedAt: z.string(),
  secretsIncluded: z.boolean().default(false),
  workspace: z.object({
    name: z.string().max(100),
    description: z.string().max(500).nullable().optional(),
  }),
  collections: z.array(nativeCollectionSchema).max(500),
  environments: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        kind: z.enum(["STANDARD", "GLOBALS"]),
        variables: z.array(nativeVariableSchema).max(1000),
      }),
    )
    .max(200),
});
export type WorkspaceBackup = z.infer<typeof backupSchema>;

export interface BackupPreview {
  version: number;
  compatible: boolean;
  exportedAt: string;
  workspaceName: string;
  secretsIncluded: boolean;
  collections: { name: string; requests: number; folders: number }[];
  environments: { name: string; kind: string; variables: number }[];
}

export const restoreInputSchema = z.object({
  data: z.unknown(),
  mode: z.enum(["merge", "replace"]),
  /** For "replace": must equal the current workspace name. */
  confirmName: z.string().optional(),
});
