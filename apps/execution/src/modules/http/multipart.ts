import { randomBytes } from "node:crypto";
import type { ExecutionBody } from "@post-woman/shared";

type MultipartBody = Extract<ExecutionBody, { kind: "multipart" }>;

function quote(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, " ");
}

/** Serializes multipart/form-data (RFC 7578) into a single buffer. */
export function encodeMultipart(body: MultipartBody): { buffer: Buffer; contentType: string } {
  const boundary = `----POST_WOMAN${randomBytes(12).toString("hex")}`;
  const chunks: Buffer[] = [];
  for (const part of body.parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${quote(part.name)}"`;
    if (part.fileBase64 !== undefined) {
      head += `; filename="${quote(part.fileName ?? "file")}"\r\nContent-Type: ${(part.contentType ?? "application/octet-stream").replace(/[\r\n]/g, "")}`;
    }
    head += "\r\n\r\n";
    chunks.push(Buffer.from(head, "utf8"));
    chunks.push(
      part.fileBase64 !== undefined
        ? Buffer.from(part.fileBase64, "base64")
        : Buffer.from(part.value ?? "", "utf8"),
    );
    chunks.push(Buffer.from("\r\n"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    buffer: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}
