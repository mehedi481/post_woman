import { z } from "zod";
import {
  requestAuthSchema,
  requestDraftSchema,
  type RequestAuth,
  type RequestDraft,
} from "./http/schema";
import { variableInputSchema, type VariableView } from "./variables";

export const resourceNameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(200, "Name must be at most 200 characters");
export const resourceIdSchema = z.string().regex(/^[a-z0-9]{20,32}$/, "Invalid id");

/** Placeholder sent instead of stored credentials to users without secret access. */
export const REDACTED = "••••••••";

/** Container (collection/folder) auth cannot "inherit" at the collection level. */
export const collectionAuthSchema = requestAuthSchema;

export const containerScriptsSchema = z.object({
  preRequest: z.string().max(100_000).default(""),
  test: z.string().max(100_000).default(""),
});
export type ContainerScripts = z.infer<typeof containerScriptsSchema>;

export const createCollectionInputSchema = z.object({
  name: resourceNameSchema,
  description: z.string().max(10_000).optional(),
});

export const updateCollectionInputSchema = z.object({
  name: resourceNameSchema.optional(),
  description: z.string().max(10_000).nullable().optional(),
  auth: collectionAuthSchema.optional(),
  scripts: containerScriptsSchema.optional(),
  variables: z.array(variableInputSchema).max(500).optional(),
  expectedVersion: z.number().int().positive(),
});
export type UpdateCollectionInput = z.infer<typeof updateCollectionInputSchema>;

export const createFolderInputSchema = z.object({
  name: resourceNameSchema,
  parentFolderId: resourceIdSchema.nullable().optional(),
});

export const updateFolderInputSchema = z.object({
  name: resourceNameSchema.optional(),
  auth: requestAuthSchema.optional(),
  scripts: containerScriptsSchema.optional(),
  expectedVersion: z.number().int().positive(),
});
export type UpdateFolderInput = z.infer<typeof updateFolderInputSchema>;

export const createRequestInputSchema = z.object({
  name: resourceNameSchema,
  folderId: resourceIdSchema.nullable().optional(),
  draft: requestDraftSchema,
});

export const updateRequestInputSchema = z.object({
  name: resourceNameSchema.optional(),
  draft: requestDraftSchema.optional(),
  expectedVersion: z.number().int().positive(),
});
export type UpdateRequestInput = z.infer<typeof updateRequestInputSchema>;

export const moveInputSchema = z.object({
  kind: z.enum(["request", "folder"]),
  id: resourceIdSchema,
  collectionId: resourceIdSchema,
  folderId: resourceIdSchema.nullable(),
  /** Sibling to insert before; null appends at the end. */
  beforeId: resourceIdSchema.nullable(),
});
export type MoveInput = z.infer<typeof moveInputSchema>;

export interface TreeRequest {
  id: string;
  name: string;
  method: RequestDraft["method"];
  collectionId: string;
  folderId: string | null;
  position: number;
}

export interface TreeFolder {
  id: string;
  name: string;
  collectionId: string;
  parentFolderId: string | null;
  position: number;
  version: number;
}

export interface TreeCollection {
  id: string;
  name: string;
  position: number;
  version: number;
}

export interface WorkspaceTree {
  collections: TreeCollection[];
  folders: TreeFolder[];
  requests: TreeRequest[];
}

export interface SavedRequest {
  id: string;
  name: string;
  collectionId: string;
  folderId: string | null;
  version: number;
  draft: RequestDraft;
  /** True when credentials in the auth config were replaced with REDACTED. */
  authRedacted: boolean;
  /** Where "inherit" auth comes from (type and source only; never credentials). */
  inheritedAuth: {
    type: RequestAuth["type"];
    sourceKind: "folder" | "collection";
    sourceName: string;
  } | null;
  updatedAt: string;
  updatedBy: string | null;
}

export interface CollectionDetail {
  id: string;
  name: string;
  description: string | null;
  auth: RequestAuth;
  authRedacted: boolean;
  scripts: ContainerScripts;
  variables: VariableView[];
  version: number;
}

export interface FolderDetail {
  id: string;
  name: string;
  collectionId: string;
  parentFolderId: string | null;
  auth: RequestAuth;
  authRedacted: boolean;
  scripts: ContainerScripts;
  version: number;
}

// ── Environments ───────────────────────────────────────────

export const createEnvironmentInputSchema = z.object({ name: resourceNameSchema });

export const updateEnvironmentInputSchema = z.object({
  name: resourceNameSchema.optional(),
  /** Full replacement list of variables (rows not included are deleted). */
  variables: z.array(variableInputSchema).max(1000).optional(),
  expectedVersion: z.number().int().positive(),
});
export type UpdateEnvironmentInput = z.infer<typeof updateEnvironmentInputSchema>;

export interface EnvironmentSummary {
  id: string;
  name: string;
  kind: "STANDARD" | "GLOBALS";
  version: number;
  variableCount: number;
}

export interface EnvironmentDetail extends EnvironmentSummary {
  variables: VariableView[];
}

// ── History ────────────────────────────────────────────────

export interface HistoryEntry {
  id: string;
  method: string;
  url: string;
  status: number | null;
  errorCode: string | null;
  durationMs: number;
  responseSize: number;
  requestId: string | null;
  createdAt: string;
}

export interface HistoryDetail extends HistoryEntry {
  name: string;
  draft: RequestDraft;
}

/** Removes transient file contents from a draft before it is persisted. */
export function stripTransientData(draft: RequestDraft): RequestDraft {
  const body = draft.body;
  if (body.mode === "multipart") {
    return {
      ...draft,
      body: {
        ...body,
        fields: body.fields.map((f) =>
          f.file
            ? {
                ...f,
                file: { name: f.file.name, contentType: f.file.contentType, size: f.file.size },
              }
            : f,
        ),
      },
    };
  }
  if (body.mode === "binary" && body.file) {
    return {
      ...draft,
      body: {
        ...body,
        file: { name: body.file.name, contentType: body.file.contentType, size: body.file.size },
      },
    };
  }
  return draft;
}

/** Replaces credential strings in an auth config with REDACTED. */
export function redactAuth(auth: RequestAuth): RequestAuth {
  const r = (s: string) => (s === "" ? "" : REDACTED);
  switch (auth.type) {
    case "bearer":
      return { ...auth, token: r(auth.token) };
    case "basic":
      return { ...auth, password: r(auth.password) };
    case "apikey":
      return { ...auth, value: r(auth.value) };
    case "custom":
      return { ...auth, headers: auth.headers.map((h) => ({ ...h, value: r(h.value) })) };
    default:
      return auth;
  }
}

/**
 * Restores REDACTED placeholders from the stored auth (when a user without secret access
 * sends or edits a request whose credentials were hidden from them).
 */
export function unredactAuth(incoming: RequestAuth, stored: RequestAuth): RequestAuth {
  if (incoming.type !== stored.type) return incoming;
  switch (incoming.type) {
    case "bearer":
      return incoming.token === REDACTED && stored.type === "bearer"
        ? { ...incoming, token: stored.token }
        : incoming;
    case "basic":
      return incoming.password === REDACTED && stored.type === "basic"
        ? { ...incoming, password: stored.password }
        : incoming;
    case "apikey":
      return incoming.value === REDACTED && stored.type === "apikey"
        ? { ...incoming, value: stored.value }
        : incoming;
    case "custom": {
      if (stored.type !== "custom") return incoming;
      return {
        ...incoming,
        headers: incoming.headers.map((h) => {
          if (h.value !== REDACTED) return h;
          const match =
            stored.headers.find((s) => s.id === h.id) ??
            stored.headers.find((s) => s.key === h.key);
          return match ? { ...h, value: match.value } : h;
        }),
      };
    }
    default:
      return incoming;
  }
}
