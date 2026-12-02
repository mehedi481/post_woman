import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * Short-lived HMAC-signed tokens for web → execution service calls (and WebSocket tickets).
 * Format: base64url(JSON payload) "." base64url(HMAC-SHA256(payload)).
 * Server-only: import from "@post-woman/shared/server".
 */

export interface InternalTokenClaims {
  /** User id the call is made on behalf of (used for rate limiting and audit). */
  sub: string;
  /** Workspace id. */
  wid: string;
  /** Purpose binding, so an HTTP token cannot be used as a WebSocket ticket. */
  aud: "http" | "ws";
  /** Expiry, seconds since epoch. */
  exp: number;
  jti: string;
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export function signInternalToken(
  secret: string,
  claims: Omit<InternalTokenClaims, "exp" | "jti">,
  ttlSeconds = 60,
): string {
  if (secret.length < 32) throw new Error("INTERNAL_SERVICE_SECRET must be at least 32 characters");
  const payload: InternalTokenClaims = {
    ...claims,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    jti: randomUUID(),
  };
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = b64url(createHmac("sha256", secret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyInternalToken(
  secret: string,
  token: string,
  audience: InternalTokenClaims["aud"],
): InternalTokenClaims | null {
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let claims: InternalTokenClaims;
  try {
    claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as InternalTokenClaims;
  } catch {
    return null;
  }
  if (claims.aud !== audience) return null;
  if (typeof claims.exp !== "number" || claims.exp < Math.floor(Date.now() / 1000)) return null;
  if (typeof claims.sub !== "string" || typeof claims.wid !== "string") return null;
  return claims;
}
