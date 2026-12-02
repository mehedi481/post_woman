import "server-only";
import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url(),
  AUTH_REQUIRE_EMAIL_VERIFICATION: booleanString,
  /** Sign-ups per IP per minute (Better Auth rate limit). */
  AUTH_SIGNUP_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(5),
  EMAIL_PROVIDER: z.enum(["console", "smtp"]).default("console"),
  EMAIL_FROM: z.string().min(1).default("POST_WOMAN <no-reply@localhost>"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: booleanString,
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  EXECUTION_URL: z.string().url().default("http://127.0.0.1:4000"),
  EXECUTION_WS_PUBLIC_URL: z.string().default("ws://localhost:4000"),
  INTERNAL_SERVICE_SECRET: z
    .string()
    .min(32, "INTERNAL_SERVICE_SECRET must be at least 32 characters"),
  ENCRYPTION_KEY: z.string().min(1, "ENCRYPTION_KEY is required"),
  ENCRYPTION_KEYS_PREVIOUS: z.string().default(""),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/** Validated server configuration. Throws with a readable message on misconfiguration. */
export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid server environment configuration:\n${issues.join("\n")}`);
  }
  if (parsed.data.EMAIL_PROVIDER === "smtp" && !parsed.data.SMTP_HOST) {
    throw new Error("EMAIL_PROVIDER=smtp requires SMTP_HOST");
  }
  cached = parsed.data;
  return cached;
}

/** Test hook: re-read process.env on next access. */
export function resetServerEnvCache() {
  cached = undefined;
}
