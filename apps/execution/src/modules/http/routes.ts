import type { FastifyInstance } from "fastify";
import { executeHttpRequestSchema } from "@post-woman/shared";
import type { Config } from "../../config";
import { requireInternalToken } from "../../plugins/auth";
import type { UserLimiter } from "../../plugins/limits";
import type { IpPolicyOptions } from "../security/ip-policy";
import { executeHttp } from "./executor";

export function registerHttpRoutes(
  app: FastifyInstance,
  deps: { config: Config; policy: IpPolicyOptions; limiter: UserLimiter },
) {
  app.post(
    "/v1/http/execute",
    { preHandler: requireInternalToken(deps.config.INTERNAL_SERVICE_SECRET) },
    async (req, reply) => {
      const parsed = executeHttpRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply
          .code(422)
          .send({ error: { code: "VALIDATION_FAILED", message: "Invalid execution request" } });
      }
      const caller = req.caller!;
      const release = deps.limiter.acquire(caller.sub);
      if (!release) {
        return reply.send({
          ok: false,
          error: {
            code: "RATE_LIMITED",
            message: "Too many requests. Slow down and try again shortly.",
          },
          timings: { ttfbMs: null, totalMs: 0 },
          redirects: [],
        });
      }

      // Abort the outbound request if the caller (apps/web) disconnects.
      const controller = new AbortController();
      const onClose = () => {
        if (!reply.raw.writableFinished) controller.abort();
      };
      reply.raw.on("close", onClose);
      try {
        const result = await executeHttp(
          parsed.data,
          { policy: deps.policy, maxResponseBytes: deps.config.EXECUTION_MAX_RESPONSE_BYTES },
          controller.signal,
        );
        let host = "";
        try {
          host = new URL(parsed.data.url).host;
        } catch {
          /* invalid url already reported in result */
        }
        // Log the host only: paths and queries can carry credentials.
        req.log.info(
          {
            user: caller.sub,
            workspace: caller.wid,
            host,
            ok: result.ok,
            status: result.ok ? result.status : result.error.code,
            ms: result.timings.totalMs,
          },
          "http execution",
        );
        return reply.send(result);
      } finally {
        reply.raw.off("close", onClose);
        release();
      }
    },
  );
}
