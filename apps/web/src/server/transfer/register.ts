import "server-only";
import { isPostmanCollection, postmanToNative } from "@post-woman/shared";
import { AppError } from "@/server/errors";
import { registerImportDetector } from "./detect";

// Postman Collection v2.0 / v2.1
registerImportDetector((data) => {
  if (!isPostmanCollection(data)) return null;
  const r = postmanToNative(data);
  if (!r.ok) throw new AppError("VALIDATION_FAILED", r.error);
  return { source: "postman", collections: [r.collection], warnings: r.warnings };
});
