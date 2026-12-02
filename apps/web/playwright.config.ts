import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    // Registers one shared user (sign-up is rate limited) and stores its session.
    { name: "setup", testMatch: /global\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      command: "node tests/e2e/support/echo-server.mjs",
      url: "http://127.0.0.1:4100/health",
      reuseExistingServer: true,
    },
    {
      // The executor normally blocks loopback; E2E tests allow it so they can reach the echo server.
      command: "pnpm --filter @post-woman/execution start",
      url: "http://127.0.0.1:4000/health",
      env: { EXECUTION_ALLOWED_CIDRS: "127.0.0.0/8" },
      reuseExistingServer: true,
    },
    {
      command: "pnpm dev",
      url: `${baseURL}/login`,
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
});
