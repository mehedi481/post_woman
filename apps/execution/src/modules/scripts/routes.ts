import type { FastifyInstance } from "fastify";
import { runScriptsInputSchema } from "@post-woman/shared";
import type { Config } from "../../config";
import { requireInternalToken } from "../../plugins/auth";
import type { UserLimiter } from "../../plugins/limits";
import { runScripts } from "./sandbox";

export function registerScriptRoutes(
  app: FastifyInstance,
  deps: { config: Config; limiter: UserLimiter },
) {
  app.post(
    "/v1/scripts/run",
    { preHandler: requireInternalToken(deps.config.INTERNAL_SERVICE_SECRET) },
    async (req, reply) => {
      const parsed = runScriptsInputSchema.safeParse(req.body);
      if (!parsed.success)
        return reply
          .code(422)
          .send({ error: { code: "VALIDATION_FAILED", message: "Invalid script request" } });
      const release = deps.limiter.acquire(req.caller!.sub);
      if (!release) {
        return reply.send({
          variableChanges: [],
          request: null,
          tests: [],
          logs: [],
          errors: ["Too many requests. Slow down and try again shortly."],
        });
      }
      try {
        return reply.send(await runScripts(parsed.data));
      } finally {
        release();
      }
    },
  );
}
