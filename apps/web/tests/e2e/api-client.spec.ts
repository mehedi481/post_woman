import { expect, test, type Page } from "@playwright/test";
import { SHARED_USER_STATE } from "./support/state";

const ECHO = "http://127.0.0.1:4100";

async function newRequest(page: Page, url: string) {
  await page.getByRole("button", { name: "New request" }).first().click();
  const urlInput = page.getByLabel("Request URL");
  await urlInput.fill(url);
  return urlInput;
}

async function responseJson(page: Page) {
  // Read the pretty-printed body from Monaco's model via the Raw/Pretty view text.
  await expect(page.getByTestId("response-status")).toBeVisible();
  const read = () =>
    page.evaluate(() => {
      const w = window as unknown as {
        monaco?: {
          editor: { getEditors(): { getValue(): string; getOption(o: number): unknown }[] };
        };
      };
      // The response editor is the read-only one holding a JSON document.
      const values = (w.monaco?.editor.getEditors() ?? []).map((e) => e.getValue());
      return (
        values.filter((v) => v.trimStart().startsWith("{") && v.includes('"method"')).pop() ?? ""
      );
    });
  await expect.poll(read, { timeout: 10_000 }).not.toBe("");
  const text = await read();
  return JSON.parse(text) as {
    method: string;
    query: Record<string, string>;
    headers: Record<string, string>;
    body: string;
  };
}

test.describe("API client", () => {
  test.use({ storageState: SHARED_USER_STATE });
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForURL(/\/w\/[a-z0-9]+$/);
  });

  test("sends a GET with query params, header and bearer auth through the server", async ({
    page,
  }) => {
    const urlInput = await newRequest(page, `${ECHO}/users?page=1`);

    // Params table reflects the URL; adding a param updates the URL.
    await page.getByRole("tab", { name: /Params/ }).click();
    await expect(
      page.getByRole("table", { name: "Query parameters" }).getByLabel("Key").first(),
    ).toHaveValue("page");
    await page
      .getByRole("table", { name: "Query parameters" })
      .getByLabel("Key")
      .last()
      .fill("limit");
    await page
      .getByRole("table", { name: "Query parameters" })
      .getByLabel("Value")
      .nth(1)
      .fill("20");
    await expect(urlInput).toHaveValue(`${ECHO}/users?page=1&limit=20`);

    await page.getByRole("tab", { name: /Headers/ }).click();
    await page.getByRole("table", { name: "Headers" }).getByLabel("Header").last().fill("X-Trace");
    await page.getByRole("table", { name: "Headers" }).getByLabel("Value").nth(0).fill("abc");

    await page.getByRole("tab", { name: /Authorization/ }).click();
    await page.getByLabel("Type").click();
    await page.getByRole("option", { name: "Bearer token" }).click();
    await page.getByLabel("Token").fill("s3cr3t");

    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByTestId("response-status")).toHaveText("200 OK");
    const echoed = await responseJson(page);
    expect(echoed.method).toBe("GET");
    expect(echoed.query).toEqual({ page: "1", limit: "20" });
    expect(echoed.headers["x-trace"]).toBe("abc");
    expect(echoed.headers.authorization).toBe("Bearer s3cr3t");
    expect(echoed.headers.origin).toBeUndefined(); // executed server-side, not by the browser

    await page
      .getByRole("tab", { name: /^Headers/ })
      .last()
      .click();
    await expect(page.getByRole("table", { name: "Response headers" })).toContainText("x-echo");
  });

  test("sends a POST with a JSON body", async ({ page }) => {
    await newRequest(page, `${ECHO}/items`);
    await page.getByLabel("HTTP method").click();
    await page.getByRole("option", { name: "POST" }).click();
    await page.getByRole("tab", { name: /Body/ }).click();
    await page.getByRole("radio", { name: "Raw" }).click();
    const editor = page.getByRole("code").first();
    await editor.click();
    await page.keyboard.type('{"name":"widget"');
    await page.keyboard.press("Control+Enter");
    await expect(page.getByTestId("response-status")).toHaveText("200 OK");
    const echoed = await responseJson(page);
    expect(echoed.method).toBe("POST");
    expect(echoed.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(echoed.body)).toEqual({ name: "widget" });
  });

  test("cancels a slow request", async ({ page }) => {
    await newRequest(page, `${ECHO}/slow`);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Sending request…")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).first().click();
    await expect(page.getByText("Request cancelled")).toBeVisible();
  });

  test("shows clear errors for blocked destinations and invalid URLs", async ({ page }) => {
    await newRequest(page, "http://169.254.169.254/latest/meta-data/");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Destination blocked")).toBeVisible();
    await page.getByLabel("Request URL").fill("ftp://example.com/file");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText(/Unsupported protocol/).first()).toBeVisible();
  });

  test("renders HTML previews in a sandbox without running scripts", async ({ page }) => {
    await newRequest(page, `${ECHO}/html`);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByTestId("response-status")).toHaveText("200 OK");
    await page.getByRole("button", { name: "Preview" }).click();
    const frame = page.frameLocator('iframe[title="HTML preview"]');
    await expect(frame.getByRole("heading", { name: "Hello preview" })).toBeVisible();
    expect(
      await page.evaluate(() => (window as unknown as { pwned?: number }).pwned),
    ).toBeUndefined();
  });

  test("shows 4xx/5xx statuses", async ({ page }) => {
    await newRequest(page, `${ECHO}/status/503`);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByTestId("response-status")).toHaveText("503 Service Unavailable");
  });
});
