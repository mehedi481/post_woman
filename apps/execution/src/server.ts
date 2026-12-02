import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "./config";
import { registerHttpRoutes } from "./modules/http/routes";
import { registerScriptRoutes } from "./modules/scripts/routes";
import { registerWebSocketGateway } from "./modules/websocket/gateway";
import { parseCidrs, type IpPolicyOptions } from "./modules/security/ip-policy";
import { UserLimiter } from "./plugins/limits";

export interface BuiltServer {
  app: FastifyInstance;
  policy: IpPolicyOptions;
}

export async function buildServer(config: Config): Promise<BuiltServer> {
  const app = Fastify({
    logger: {
      level: config.NODE_ENV === "test" ? "silent" : config.LOG_LEVEL,
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", "req.body"],
        censor: "[REDACTED]",
      },
    },
    bodyLimit: config.EXECUTION_MAX_REQUEST_BYTES,
    disableRequestLogging: config.NODE_ENV === "production",
  });

  const policy: IpPolicyOptions = {
    allowPrivateNetworks: config.EXECUTION_ALLOW_PRIVATE_NETWORKS,
    allowedCidrs: parseCidrs(config.EXECUTION_ALLOWED_CIDRS),
  };
  const limiter = new UserLimiter(
    config.EXECUTION_RATE_LIMIT_PER_MINUTE,
    config.EXECUTION_MAX_CONCURRENT_PER_USER,
  );

  app.setErrorHandler((err: { statusCode?: number; message?: string }, _req, reply) => {
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status === 500) app.log.error({ err }, "unhandled error");
    void reply.code(status).send({
      error: {
        code: status === 413 ? "REQUEST_TOO_LARGE" : status === 500 ? "INTERNAL" : "BAD_REQUEST",
        message: status === 500 ? "Internal error" : (err.message ?? "Bad request"),
      },
    });
  });

  app.get("/health", async () => ({
    status: "ok",
    allowPrivateNetworks: policy.allowPrivateNetworks,
  }));
  registerHttpRoutes(app, { config, policy, limiter });
  registerScriptRoutes(app, { config, limiter });
  registerWebSocketGateway(app, { config, policy });

  return { app, policy };
}
