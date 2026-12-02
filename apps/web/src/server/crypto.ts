import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { serverEnv } from "@/server/env";

/**
 * Authenticated encryption for secrets at rest (ADR-006).
 * Envelope: v1.<keyId>.<iv>.<tag>.<ciphertext> (base64url parts).
 * The AAD binds a ciphertext to its purpose and tenant (e.g. "env-var:<workspaceId>"), so
 * a value copied into another workspace's row fails to decrypt.
 */

interface Key {
  id: string;
  bytes: Buffer;
}

let keys: { current: Key; all: Map<string, Key> } | undefined;

function parseKey(b64: string): Key {
  const bytes = Buffer.from(b64.trim(), "base64");
  if (bytes.length !== 32) throw new Error("ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  // Key id: short fingerprint, so rotated keys can be selected on decrypt.
  const id = createHash("sha256").update(bytes).digest("base64url").slice(0, 8);
  return { id, bytes };
}

function loadKeys() {
  if (keys) return keys;
  const env = serverEnv();
  const current = parseKey(env.ENCRYPTION_KEY);
  const all = new Map<string, Key>([[current.id, current]]);
  for (const k of env.ENCRYPTION_KEYS_PREVIOUS.split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const prev = parseKey(k);
    all.set(prev.id, prev);
  }
  keys = { current, all };
  return keys;
}

export function encrypt(plaintext: string, aad: string): string {
  const { current } = loadKeys();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", current.bytes, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    current.id,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ct.toString("base64url"),
  ].join(".");
}

export class DecryptionError extends Error {
  constructor() {
    super("Stored secret could not be decrypted");
    this.name = "DecryptionError";
  }
}

export function decrypt(envelope: string, aad: string): string {
  const parts = envelope.split(".");
  if (parts.length !== 5 || parts[0] !== "v1") throw new DecryptionError();
  const [, keyId, iv, tag, ct] = parts as [string, string, string, string, string];
  const key = loadKeys().all.get(keyId);
  if (!key) throw new DecryptionError();
  try {
    const decipher = createDecipheriv("aes-256-gcm", key.bytes, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(ct, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new DecryptionError();
  }
}

export function encryptJson(value: unknown, aad: string): string {
  return encrypt(JSON.stringify(value), aad);
}

export function decryptJson<T>(envelope: string, aad: string): T {
  return JSON.parse(decrypt(envelope, aad)) as T;
}

/** AAD helpers: one place defines how ciphertexts are bound to tenants. */
export const aad = {
  requestAuth: (workspaceId: string) => `request-auth:${workspaceId}`,
  containerAuth: (workspaceId: string) => `container-auth:${workspaceId}`,
  variable: (workspaceId: string) => `variable:${workspaceId}`,
  currentValue: (userId: string, workspaceId: string) => `current-value:${userId}:${workspaceId}`,
  snapshot: (workspaceId: string) => `snapshot:${workspaceId}`,
  history: (userId: string, workspaceId: string) => `history:${userId}:${workspaceId}`,
  cookie: (userId: string, workspaceId: string) => `cookie:${userId}:${workspaceId}`,
  proxy: (workspaceId: string) => `proxy:${workspaceId}`,
};

/** Test hook: forget cached keys after env changes. */
export function resetKeyCache() {
  keys = undefined;
}
