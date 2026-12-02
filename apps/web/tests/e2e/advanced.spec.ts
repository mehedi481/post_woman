import { expect, test, type Page } from "@playwright/test";
import { SHARED_USER_STATE } from "./support/state";

const ECHO = "http://127.0.0.1:4100";
test.use({ storageState: SHARED_USER_STATE });

async function gotoClient(page: Page) {
  await page.goto("/");
  await page.waitForURL(/\/w\/[a-z0-9]+$/);
}

async function newRequest(page: Page, url: string) {
  await page.getByRole("button", { name: "New request tab" }).click();
  await page.getByLabel("Request URL").fill(url);
}

/** Replaces the content of the Monaco editor labelled `label` (after it has fully mounted). */
async function setEditor(page: Page, label: string, text: string) {
  await expect(page.getByRole("textbox", { name: label })).toBeAttached();
  await page.waitForTimeout(300);
  await page.evaluate(
    ({ label, text }) => {
      const w = window as unknown as {
        monaco: {
          editor: {
            getEditors(): { getRawOptions(): { ariaLabel?: string }; setValue(v: string): void }[];
          };
        };
      };
      const ed = w.monaco.editor.getEditors().find((e) => e.getRawOptions().ariaLabel === label);
      if (!ed) throw new Error(`editor ${label} not found`);
      ed.setValue(text);
    },
    { label, text },
  );
}

test("pre-request and test scripts run in the sandbox", async ({ page }) => {
  await gotoClient(page);
  await newRequest(page, `${ECHO}/scripted`);
  await page.getByRole("tab", { name: /^Pre-request/ }).click();
  await expect(page.getByRole("code").first()).toBeVisible();
  await setEditor(
    page,
    "Pre-request script",
    `pw.request.headers.set("X-From-Script", "yes"); pw.variables.set("n", "42"); console.log("pre ran");`,
  );
  await page
    .getByRole("tab", { name: /^Tests/ })
    .first()
    .click();
  await setEditor(
    page,
    "Test script",
    `test("Status code should be 200", () => { expect(response.status).toBe(200); });
test("Script header arrived", () => { expect(response.json().headers["x-from-script"]).toBe("yes"); });
test("This one fails", () => { expect(response.json().method).toBe("POST"); });
console.log("local n =", pw.variables.get("n"));`,
  );
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("response-status")).toHaveText("200 OK");
  const testsTab = page.getByRole("tab", { name: /Tests\s*2\/3/ });
  await expect(testsTab).toBeVisible();
  await testsTab.click();
  const results = page.getByRole("list", { name: "Test results" });
  await expect(results).toContainText("Status code should be 200");
  await expect(results).toContainText('Expected: "GET" to be "POST"');
  await expect(page.getByText("local n = 42")).toBeVisible();
});

test("sandbox stops runaway scripts without breaking the request", async ({ page }) => {
  await gotoClient(page);
  await newRequest(page, `${ECHO}/loop`);
  await page
    .getByRole("tab", { name: /^Tests/ })
    .first()
    .click();
  await expect(page.getByRole("code").first()).toBeVisible();
  await setEditor(page, "Test script", "while (true) {}");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("response-status")).toHaveText("200 OK", { timeout: 15_000 });
  await page.getByRole("tab", { name: /Tests\s*0\/0/ }).click();
  await expect(page.getByText("Request tests: Script timed out")).toBeVisible();
});

test("JSON tree view, multipart file upload and cookies", async ({ page }) => {
  await gotoClient(page);
  await newRequest(page, `${ECHO}/tree?x=1`);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("response-status")).toHaveText("200 OK");
  await page.getByRole("button", { name: "Tree", exact: true }).click();
  await expect(page.getByRole("tree", { name: "JSON tree" })).toContainText('"method"');
  await page.getByLabel("Search JSON").fill("x");
  await expect(page.getByRole("tree", { name: "JSON tree" })).toContainText('"query"');

  // Multipart upload with a real file.
  await page.getByLabel("Request URL").fill(`${ECHO}/upload`);
  await page.getByLabel("HTTP method").click();
  await page.getByRole("option", { name: "POST" }).click();
  await page.getByRole("tab", { name: /^Body/ }).first().click();
  await page.getByRole("radio", { name: "form-data" }).click();
  const form = page.getByRole("table", { name: "Form data" });
  await form.getByLabel("Key").first().fill("note");
  await form.getByLabel("Value").first().fill("hello");
  await form.getByLabel("Key").last().fill("attachment");
  await form.getByLabel("Field type").nth(1).selectOption("file");
  await form.getByLabel("File for attachment").setInputFiles({
    name: "hello.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("FILE-CONTENT-123"),
  });
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("response-status")).toHaveText("200 OK");
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as { monaco: { editor: { getEditors(): { getValue(): string }[] } } }
        ).monaco.editor
          .getEditors()
          .map((e) => e.getValue())
          .join("\n"),
      ),
    )
    .toContain("FILE-CONTENT-123");

  // Cookies set by a response are stored and sent on the next request.
  await newRequest(page, `${ECHO}/cookie`);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("response-status")).toHaveText("200 OK");
  await page.getByRole("button", { name: "Send" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as { monaco: { editor: { getEditors(): { getValue(): string }[] } } }
        ).monaco.editor
          .getEditors()
          .map((e) => e.getValue())
          .join("\n"),
      ),
    )
    .toContain("session=xyz");
  await page.getByRole("tab", { name: /^Cookies/ }).click();
  await page.getByRole("button", { name: "Manage cookies" }).click();
  await expect(page.getByRole("list", { name: "Cookies for 127.0.0.1" })).toContainText("session");
  await page.getByRole("button", { name: "Delete session" }).click();
  await expect(page.getByText("No cookies yet")).toBeVisible();
});

test("collection runner and Postman import", async ({ page }) => {
  await gotoClient(page);
  const suffix = Date.now().toString(36);
  await page.getByRole("button", { name: "Import" }).click();
  await page.getByRole("tab", { name: "Collection file" }).click();
  const postman = {
    info: {
      name: `Runner ${suffix}`,
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    variable: [{ key: "base", value: ECHO }],
    item: [
      {
        name: "First",
        request: { method: "GET", url: "{{base}}/one" },
        event: [
          {
            listen: "test",
            script: {
              exec: [
                "pm.test('ok', () => pm.expect(pm.response.code).toBe(200));",
                "pm.collectionVariables.set('step', 'one-done');",
              ],
            },
          },
        ],
      },
      {
        name: "Second",
        request: {
          method: "POST",
          url: "{{base}}/two",
          body: { mode: "raw", raw: '{"s":"{{step}}"}', options: { raw: { language: "json" } } },
        },
        event: [
          {
            listen: "test",
            script: {
              exec: [
                "pm.test('saw step', () => pm.expect(JSON.parse(pm.response.json().body).s).toBe('one-done'));",
              ],
            },
          },
        ],
      },
      {
        name: "Broken",
        request: { method: "GET", url: "{{base}}/status/500" },
        event: [
          {
            listen: "test",
            script: { exec: ["test('is 200', () => expect(response.status).toBe(200));"] },
          },
        ],
      },
    ],
  };
  await page.getByLabel("Collection JSON file").setInputFiles({
    name: "pm.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(postman)),
  });
  await expect(page.getByText(/Imported 1 collection\(s\) from Postman/)).toBeVisible();
  const name = `Runner ${suffix}`;
  await page.getByRole("button", { name: `Collapse collection ${name}` }).hover();
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: "Run collection" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText(/3\/3 requests · 2 tests passed · 1 failed/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("list", { name: "Run results" })).toContainText("✗ is 200");
});

test("WebSocket client sends and receives messages", async ({ page }) => {
  await gotoClient(page);
  await page.getByRole("link", { name: "WebSocket" }).click();
  await page.getByLabel("WebSocket URL").fill("ws://127.0.0.1:4100/ws");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  const log = page.getByRole("log", { name: "WebSocket messages" });
  await expect(log).toContainText("Connected in");
  await expect(log).toContainText("welcome");
  await page.getByLabel("Message", { exact: true }).fill("hi there");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(log).toContainText("echo:hi there");
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(log).toContainText("Closed");

  // Blocked destinations are refused by the gateway.
  await page.getByLabel("WebSocket URL").fill("ws://169.254.169.254/");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(log).toContainText("not allowed");
});
