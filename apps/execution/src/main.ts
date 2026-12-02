import { loadConfig } from "./config";
import { buildServer } from "./server";

const config = loadConfig();
const { app } = await buildServer(config);

const shutdown = async (signal: string) => {
  app.log.info({ signal }, "shutting down");
  await app.close();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

await app.listen({ host: config.EXECUTION_HOST, port: config.EXECUTION_PORT });
if (config.EXECUTION_ALLOW_PRIVATE_NETWORKS) {
  app.log.warn("EXECUTION_ALLOW_PRIVATE_NETWORKS=true: requests to private networks are permitted");
}
