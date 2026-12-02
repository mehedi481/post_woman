import { bytesToBase64 } from "./response";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_TOTAL_UPLOAD_BYTES = 20 * 1024 * 1024;

export interface PickedFile {
  name: string;
  contentType: string;
  size: number;
  base64: string;
}

/** Reads a user-selected file into memory (transient; never persisted with the request). */
export async function readPickedFile(file: File): Promise<PickedFile> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(
      `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_FILE_BYTES / 1024 / 1024} MB per file.`,
    );
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return {
    name: file.name,
    contentType: file.type || "application/octet-stream",
    size: file.size,
    base64: bytesToBase64(bytes),
  };
}
