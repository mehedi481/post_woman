import "server-only";
import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** 25-char lowercase id ("c" + 24 random base36 chars), compatible with Prisma cuids. */
export function createId(): string {
  const bytes = randomBytes(24);
  let out = "c";
  for (const b of bytes) out += ALPHABET[b % 36];
  return out;
}
