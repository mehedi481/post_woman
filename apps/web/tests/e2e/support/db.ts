import { execFileSync } from "node:child_process";
import path from "node:path";
import { config } from "dotenv";

// Playwright runs from apps/web.
config({ path: path.resolve(process.cwd(), "../../.env"), quiet: true });

/**
 * Test-only shortcut: marks an email address as verified in the dev database (the
 * verification link is only written to the server log when email delivery is not configured).
 */
export function markEmailVerified(email: string) {
  const url = new URL(process.env.DATABASE_URL!);
  execFileSync(
    "mysql",
    [
      "-h",
      url.hostname,
      "-P",
      url.port || "3306",
      "-u",
      decodeURIComponent(url.username),
      `-p${decodeURIComponent(url.password)}`,
      url.pathname.slice(1),
      "-e",
      `UPDATE user SET emailVerified = 1 WHERE email = '${email.replace(/'/g, "")}'`,
    ],
    { stdio: "pipe" },
  );
}
