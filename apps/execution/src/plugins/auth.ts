import type { FastifyReply, FastifyRequest } from "fastify";
import { verifyInternalToken, type InternalTokenClaims } from "@post-woman/shared/server";

declare module "fastify" {
  interface FastifyRequest {
    caller?: InternalTokenClaims;
  }
}

/** Requires a valid internal token minted by apps/web. */
export function requireInternalToken(secret: string) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    const claims = token ? verifyInternalToken(secret, token, "http") : null;
    if (!claims) {
      return reply
        .code(401)
        .send({ error: { code: "UNAUTHENTICATED", message: "Invalid internal token" } });
    }
    req.caller = claims;
  };
}
