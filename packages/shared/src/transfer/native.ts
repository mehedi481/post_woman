import { z } from "zod";
import { requestAuthSchema, requestDraftSchema } from "../http/schema";

/**
 * POST_WOMAN native collection format, version 1. Documented in docs/features/import-export.md.
 * Secret values and credentials are omitted unless explicitly requested by the exporter.
 */

export const NATIVE_COLLECTION_FORMAT = "post_woman/collection";
export const NATIVE_COLLECTION_VERSION = 1;
export const MAX_IMPORT_ITEMS = 5000;
export const MAX_IMPORT_DEPTH = 16;

export const nativeVariableSchema = z.object({
  key: z.string().min(1).max(255),
  value: z.string().max(100_000),
  isSecret: z.boolean().default(false),
  enabled: z.boolean().default(true),
  description: z.string().max(1000).optional(),
});
export type NativeVariable = z.infer<typeof nativeVariableSchema>;

const scriptsSchema = z.object({
  preRequest: z.string().max(100_000).default(""),
  test: z.string().max(100_000).default(""),
});

export type NativeItem =
  | {
      type: "folder";
      name: string;
      auth?: z.infer<typeof requestAuthSchema>;
      scripts?: z.infer<typeof scriptsSchema>;
      items: NativeItem[];
    }
  | { type: "request"; name: string; request: z.infer<typeof requestDraftSchema> };

export const nativeItemSchema: z.ZodType<NativeItem> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({
      type: z.literal("folder"),
      name: z.string().min(1).max(200),
      auth: requestAuthSchema.optional(),
      scripts: scriptsSchema.optional(),
      items: z.array(nativeItemSchema).max(MAX_IMPORT_ITEMS),
    }),
    z.object({
      type: z.literal("request"),
      name: z.string().min(1).max(200),
      request: requestDraftSchema,
    }),
  ]),
) as z.ZodType<NativeItem>;

export const nativeCollectionSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(10_000).optional(),
  auth: requestAuthSchema.optional(),
  scripts: scriptsSchema.optional(),
  variables: z.array(nativeVariableSchema).max(1000).default([]),
  items: z.array(nativeItemSchema).max(MAX_IMPORT_ITEMS),
});
export type NativeCollection = z.infer<typeof nativeCollectionSchema>;

export const collectionExportSchema = z.object({
  format: z.literal(NATIVE_COLLECTION_FORMAT),
  version: z.literal(NATIVE_COLLECTION_VERSION),
  exportedAt: z.string(),
  secretsIncluded: z.boolean().default(false),
  collection: nativeCollectionSchema,
});
export type CollectionExport = z.infer<typeof collectionExportSchema>;

/** Counts items and max depth so imports can be bounded before touching the database. */
export function measureItems(items: NativeItem[], depth = 1): { count: number; depth: number } {
  let count = 0;
  let max = depth;
  for (const it of items) {
    count++;
    if (it.type === "folder") {
      const m = measureItems(it.items, depth + 1);
      count += m.count;
      max = Math.max(max, m.depth);
    }
  }
  return { count, depth: max };
}
