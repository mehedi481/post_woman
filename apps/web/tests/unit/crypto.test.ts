import { beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL ??= "mysql://x";
process.env.BETTER_AUTH_SECRET ??= "x".repeat(40);
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.INTERNAL_SERVICE_SECRET ??= "y".repeat(40);
const keyA = randomBytes(32).toString("base64");
const keyB = randomBytes(32).toString("base64");

describe("secret encryption", () => {
  beforeEach(async () => {
    process.env.ENCRYPTION_KEY = keyA;
    process.env.ENCRYPTION_KEYS_PREVIOUS = "";
    (await import("@/server/env")).resetServerEnvCache();
    (await import("@/server/crypto")).resetKeyCache();
  });

  it("round-trips and never stores plaintext", async () => {
    const { encrypt, decrypt } = await import("@/server/crypto");
    const ct = encrypt("s3cr3t-token", "variable:w1");
    expect(ct).not.toContain("s3cr3t");
    expect(ct.startsWith("v1.")).toBe(true);
    expect(decrypt(ct, "variable:w1")).toBe("s3cr3t-token");
    expect(encrypt("same", "a")).not.toBe(encrypt("same", "a")); // random IV
  });

  it("rejects ciphertext moved to another tenant or tampered with", async () => {
    const { encrypt, decrypt, DecryptionError } = await import("@/server/crypto");
    const ct = encrypt("value", "variable:w1");
    expect(() => decrypt(ct, "variable:w2")).toThrow(DecryptionError);
    const parts = ct.split(".");
    parts[4] = Buffer.from("tampered").toString("base64url");
    expect(() => decrypt(parts.join("."), "variable:w1")).toThrow(DecryptionError);
    expect(() => decrypt("garbage", "variable:w1")).toThrow(DecryptionError);
  });

  it("decrypts values written with a rotated (previous) key", async () => {
    const crypto = await import("@/server/crypto");
    const old = crypto.encrypt("legacy", "x");
    process.env.ENCRYPTION_KEY = keyB;
    process.env.ENCRYPTION_KEYS_PREVIOUS = keyA;
    (await import("@/server/env")).resetServerEnvCache();
    crypto.resetKeyCache();
    expect(crypto.decrypt(old, "x")).toBe("legacy");
    expect(crypto.encrypt("new", "x").split(".")[1]).not.toBe(old.split(".")[1]);
  });
});
