import { execSync } from "node:child_process";
import path from "node:path";
import { testDatabaseUrl } from "./load-env";

/** Applies migrations to the dedicated test database once per run. */
export default function setup() {
  const url = testDatabaseUrl();
  execSync("pnpm exec prisma migrate deploy", {
    cwd: path.resolve(import.meta.dirname, "../../../../packages/database"),
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}
