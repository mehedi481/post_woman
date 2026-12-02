import { expect, test, type Page } from "@playwright/test";

function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

async function register(page: Page, name: string, email: string, password: string) {
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/w\/[a-z0-9]+$/);
}

test("register → personal workspace → rename → sign out → protected → sign in", async ({
  page,
}) => {
  const email = uniqueEmail("e2e");
  const password = "e2e-password-123";
  await register(page, "E2E User", email, password);

  // Personal workspace was provisioned automatically.
  const workspaceUrl = page.url();
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "My Workspace" })).toBeVisible();
  await expect(page.getByText("created a workspace")).toBeVisible();

  // Rename it.
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Workspace name").fill("E2E Workspace");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Workspace saved")).toBeVisible();

  // Sign out.
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL(/\/login/);

  // Protected route redirects to login and back after sign-in.
  await page.goto(workspaceUrl);
  await page.waitForURL(/\/login\?next=/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(workspaceUrl);
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "E2E Workspace" })).toBeVisible();
});

test("wrong password shows an error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(uniqueEmail("nobody"));
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("a user cannot open another user's workspace", async ({ browser }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();

  await register(a, "Owner A", uniqueEmail("owner-a"), "owner-a-password");
  const aWorkspaceUrl = a.url();
  await register(b, "Intruder B", uniqueEmail("intruder-b"), "intruder-b-password");

  const res = await b.goto(aWorkspaceUrl);
  expect(res?.status()).toBe(404);
  await expect(b.getByText("you don’t have access")).toBeVisible();

  const id = aWorkspaceUrl.split("/w/")[1];
  const api = await b.request.get(`/api/workspaces/${id}`);
  expect(api.status()).toBe(404);

  await ctxA.close();
  await ctxB.close();
});
