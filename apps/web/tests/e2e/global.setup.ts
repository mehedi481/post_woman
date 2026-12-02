import { existsSync } from "node:fs";
import { request, test as setup } from "@playwright/test";
import { register } from "./support/auth";
import { SHARED_USER_STATE } from "./support/state";

setup("register shared user", async ({ page, baseURL }) => {
  // Reuse a still-valid session from a previous run (sign-up is rate limited).
  if (existsSync(SHARED_USER_STATE)) {
    const ctx = await request.newContext({ baseURL, storageState: SHARED_USER_STATE });
    const res = await ctx.get("/api/workspaces");
    await ctx.dispose();
    if (res.ok()) return;
  }
  await register(page, "Shared E2E User");
  await page.context().storageState({ path: SHARED_USER_STATE });
});
