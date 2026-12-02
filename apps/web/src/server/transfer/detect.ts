import "server-only";
import { collectionExportSchema, type NativeCollection } from "@post-woman/shared";
import { AppError } from "@/server/errors";

export interface DetectedImport {
  source: string;
  collections: NativeCollection[];
  warnings: string[];
}

type Detector = (data: unknown) => DetectedImport | null;

const detectors: Detector[] = [
  (data) => {
    const r = collectionExportSchema.safeParse(data);
    return r.success
      ? { source: "post_woman", collections: [r.data.collection], warnings: [] }
      : null;
  },
];

/** Registers additional import formats (e.g. Postman) without touching the route. */
export function registerImportDetector(d: Detector) {
  detectors.push(d);
}

/** Validates an uploaded document and converts it to native collections, or throws. */
export function detectImport(data: unknown): DetectedImport {
  if (data === null || typeof data !== "object")
    throw new AppError("VALIDATION_FAILED", "The file is not a JSON object");
  const format = (data as { format?: unknown }).format;
  for (const d of detectors) {
    const r = d(data);
    if (r) return r;
  }
  if (format === "post_woman/collection") {
    const r = collectionExportSchema.safeParse(data);
    throw new AppError(
      "VALIDATION_FAILED",
      "The POST_WOMAN collection file is invalid or from an unsupported version",
      r.success ? undefined : r.error.issues.slice(0, 10),
    );
  }
  throw new AppError(
    "VALIDATION_FAILED",
    "Unrecognized file format. Supported: POST_WOMAN collection exports and Postman Collection v2.0/v2.1.",
  );
}
