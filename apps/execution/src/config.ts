import { z } from "zod";

const bool = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  EXECUTION_HOST: z.string().default("127.0.0.1"),
  EXECUTION_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  INTERNAL_SERVICE_SECRET: z
    .string()
    .min(32, "INTERNAL_SERVICE_SECRET must be at least 32 characters"),
  /** Allow private (RFC1918, loopback, ULA) destinations. Metadata/link-local stays blocked. */
  EXECUTION_ALLOW_PRIVATE_NETWORKS: bool,
  /** Comma-separated CIDRs that are always allowed (e.g. an internal API range). */
  EXECUTION_ALLOWED_CIDRS: z.string().default(""),
  EXECUTION_MAX_RESPONSE_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
  EXECUTION_MAX_REQUEST_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(30 * 1024 * 1024),
  EXECUTION_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
  EXECUTION_MAX_CONCURRENT_PER_USER: z.coerce.number().int().positive().default(10),
  EXECUTION_MAX_WS_PER_USER: z.coerce.number().int().positive().default(5),
  /** Origins allowed to open WebSocket sessions (the web app's public URL). */
  EXECUTION_WS_ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid execution service configuration:\n${lines.join("\n")}`);
  }
  return parsed.data;
}
