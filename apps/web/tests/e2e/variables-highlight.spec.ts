import { expect, test } from "@playwright/test";
import { SHARED_USER_STATE } from "./support/state";

test.use({ storageState: SHARED_USER_STATE });

test("URL variables are highlighted and show their value on hover", async ({ page }) => {
  const suffix = Date.now().toString(36);
  await page.goto("/");
  await page.waitForURL(/\/w\/[a-z0-9]+$/);

  // Environment with a plain and a secret variable.
  await page.getByRole("link", { name: "Environments", exact: true }).click();
  await page.getByRole("button", { name: "New environment" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(`Hover ${suffix}`);
  await page.getByRole("button", { name: "Create" }).click();
  const table = page.getByRole("table", { name: `Hover ${suffix} variables` });
  await table.getByLabel("Variable name").last().fill("base_url");
  await table.getByLabel("Initial value of base_url").fill("https://api.example.com");
  await table.getByLabel("Variable name").last().fill("token");
  await table.getByLabel("Initial value of token").fill("very-secret");
  await table.getByLabel("Mark token as secret").click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Environment saved")).toBeVisible();

  await page.getByRole("link", { name: "Requests" }).click();
  await page.getByLabel("Active environment").click();
  await page.getByRole("option", { name: `Hover ${suffix}` }).click();
  await page.getByRole("button", { name: "New request tab" }).click();

  const url = page.getByLabel("Request URL");
  await url.fill("{{base_url}}/users?key={{token}}&id={{$guid}}&x={{missing}}");
  await expect(url).toHaveValue("{{base_url}}/users?key={{token}}&id={{$guid}}&x={{missing}}");

  const base = page.locator('[data-variable="base_url"]');
  await expect(base).toHaveAttribute("data-resolved", "true");
  await expect(page.locator('[data-variable="missing"]')).toHaveAttribute("data-resolved", "false");

  await base.hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("https://api.example.com");
  await expect(tip).toContainText(`Environment · Hover ${suffix}`);

  await page.getByRole("button", { name: "Send" }).hover();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.locator('[data-variable="token"]').hover();
  await expect(page.getByRole("tooltip")).toContainText("(secret)");
  await expect(page.getByRole("tooltip")).not.toContainText("very-secret");

  await page.getByRole("button", { name: "Send" }).hover();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.locator('[data-variable="missing"]').hover();
  await expect(page.getByRole("tooltip")).toContainText("Not defined");

  // Typing still works normally after interacting with tokens.
  await url.press("End");
  await url.pressSequentially("&y=1");
  await expect(url).toHaveValue("{{base_url}}/users?key={{token}}&id={{$guid}}&x={{missing}}&y=1");
});
