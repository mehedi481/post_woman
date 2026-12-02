export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk)
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

export type BodyKind =
  "json" | "html" | "xml" | "javascript" | "css" | "text" | "image" | "pdf" | "binary" | "empty";

export function classifyBody(contentType: string | null, bytes: Uint8Array): BodyKind {
  if (bytes.length === 0) return "empty";
  const ct = (contentType ?? "").toLowerCase();
  if (ct.includes("json")) return "json";
  if (ct.includes("html")) return "html";
  if (ct.includes("xml")) return "xml";
  if (ct.includes("javascript") || ct.includes("ecmascript")) return "javascript";
  if (ct.includes("text/css")) return "css";
  if (ct.startsWith("image/")) return "image";
  if (ct.includes("application/pdf")) return "pdf";
  if (ct.startsWith("text/") || ct.includes("x-www-form-urlencoded")) return "text";
  // Unknown type: sniff for text.
  const sample = bytes.subarray(0, 1024);
  let control = 0;
  for (const b of sample) if (b < 9 || (b > 13 && b < 32)) control++;
  if (control > sample.length * 0.05) return "binary";
  const text = new TextDecoder().decode(sample).trimStart();
  if (text.startsWith("{") || text.startsWith("[")) return "json";
  if (text.startsWith("<")) return /^<!doctype html|<html/i.test(text) ? "html" : "xml";
  return "text";
}

export function decodeText(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

/** Pretty-prints JSON; returns null when the text isn't valid JSON. */
export function prettyJson(text: string): string | null {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 2 : 1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export function statusTone(status: number): "success" | "warning" | "destructive" | "muted" {
  if (status >= 200 && status < 300) return "success";
  if (status >= 300 && status < 400) return "warning";
  if (status >= 400) return "destructive";
  return "muted";
}

export function extensionFor(kind: BodyKind, contentType: string | null): string {
  const map: Partial<Record<BodyKind, string>> = {
    json: "json",
    html: "html",
    xml: "xml",
    javascript: "js",
    css: "css",
    text: "txt",
    pdf: "pdf",
  };
  if (kind === "image" && contentType) return contentType.split("/")[1]?.split(";")[0] ?? "img";
  return map[kind] ?? "bin";
}

export function downloadBytes(bytes: Uint8Array, filename: string, contentType: string | null) {
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], {
    type: contentType ?? "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
