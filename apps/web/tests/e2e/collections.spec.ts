import { expect, test, type Page } from "@playwright/test";
import { SHARED_USER_STATE } from "./support/state";

const ECHO = "http://127.0.0.1:4100";
test.use({ storageState: SHARED_USER_STATE });

async function gotoClient(page: Page) {
  await page.goto("/");
  await page.waitForURL(/\/w\/[a-z0-9]+$/);
  return page.url().split("/w/")[1]!;
}

async function echoJson(page: Page) {
  await expect(page.getByTestId("response-status")).toBeVisible();
  const read = () =>
    page.evaluate(() => {
      const w = window as unknown as {
        monaco?: { editor: { getEditors(): { getValue(): string }[] } };
      };
      return (
        (w.monaco?.editor.getEditors() ?? [])
          .map((e) => e.getValue())
          .filter((v) => v.includes('"method"'))
          .pop() ?? ""
      );
    });
  await expect.poll(read, { timeout: 10_000 }).not.toBe("");
  return JSON.parse(await read()) as {
    method: string;
    path: string;
    headers: Record<string, string>;
  };
}

async function createCollection(page: Page, name: string) {
  await page.getByRole("button", { name: "New collection" }).click();
  await page.getByLabel("Collection name").fill(name);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: `Collapse collection ${name}` })).toBeVisible();
}

async function collectionAction(page: Page, collection: string, action: string) {
  await page.getByRole("button", { name: `Collapse collection ${collection}` }).hover();
  await page.getByRole("button", { name: `Actions for ${collection}` }).click();
  await page.getByRole("menuitem", { name: action }).click();
}

test("collections, auto-save, environments and variables", async ({ page }) => {
  const workspaceId = await gotoClient(page);
  const suffix = Date.now().toString(36);
  const colName = `API ${suffix}`;
  await createCollection(page, colName);

  // New request inside the collection opens a saved tab.
  await collectionAction(page, colName, "Add request");
  await expect(page.getByLabel("Request name")).toHaveValue("New Request");
  await page.getByLabel("Request name").fill(`Get users ${suffix}`);
  await page.getByLabel("Request URL").fill("{{base}}/users");
  await page.getByRole("tab", { name: /Authorization/ }).click();
  await page.getByLabel("Type").click();
  await page.getByRole("option", { name: "Bearer token" }).click();
  await page.getByLabel("Token").fill("{{token}}");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

  // Reload: the tab is restored from IndexedDB and the tree shows the saved request.
  await page.reload();
  await expect(page.getByLabel("Request URL")).toHaveValue("{{base}}/users");
  await expect(
    page.getByRole("tree", { name: "Collections" }).getByText(`Get users ${suffix}`),
  ).toBeVisible();

  // Sending without an environment warns about unresolved variables.
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/Unresolved variables: \{\{base\}\}/)).toBeVisible();

  // Create an environment with a secret.
  await page.getByRole("link", { name: "Manage environments" }).click();
  await page.getByRole("button", { name: "New environment" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(`Dev ${suffix}`);
  await page.getByRole("button", { name: "Create" }).click();
  const table = page.getByRole("table", { name: `Dev ${suffix} variables` });
  await table.getByLabel("Variable name").last().fill("base");
  await table.getByLabel("Initial value of base").fill(ECHO);
  await table.getByLabel("Variable name").last().fill("token");
  await table.getByLabel("Initial value of token").fill("s3cr3t-token");
  await table.getByLabel("Mark token as secret").click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Environment saved")).toBeVisible();

  // Select it and send: variables resolve on the server.
  await page.getByRole("link", { name: "Requests" }).click();
  await page.getByLabel("Active environment").click();
  await page.getByRole("option", { name: `Dev ${suffix}` }).click();
  await page.getByRole("button", { name: "Send" }).click();
  const echoed = await echoJson(page);
  expect(echoed.path).toBe("/users");
  expect(echoed.headers.authorization).toBe("Bearer s3cr3t-token");
  await expect(page.getByText(/Unresolved variables/)).toHaveCount(0);

  // History records it; opening from history creates a new tab.
  await page.getByRole("tab", { name: "History" }).click();
  await expect(
    page.getByRole("list", { name: "Request history" }).getByText("127.0.0.1:4100/users").first(),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Collections" }).click();

  // Server-side check: the secret is not stored in plaintext in the API response for listing.
  const envs = await page.request.get(`/api/workspaces/${workspaceId}/environments`);
  expect(await envs.text()).not.toContain("s3cr3t-token");
});

test("folders, drag-and-drop, duplicate and delete", async ({ page }) => {
  await gotoClient(page);
  const suffix = Date.now().toString(36);
  const colName = `Tree ${suffix}`;
  await createCollection(page, colName);
  await collectionAction(page, colName, "Add folder");
  await page.getByLabel("Folder name").fill(`Admin ${suffix}`);
  await page.getByRole("button", { name: "Create" }).click();
  await collectionAction(page, colName, "Add request");
  await page.getByLabel("Request name").fill(`Ping ${suffix}`);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

  const tree = page.getByRole("tree", { name: "Collections" });
  const item = tree.getByRole("button", { name: `Ping ${suffix}` }).first();
  await expect(item).toBeVisible();
  await item.dragTo(tree.getByRole("button", { name: `Collapse folder Admin ${suffix}` }));
  await expect(
    tree
      .locator('li[aria-expanded="true"]', { hasText: `Admin ${suffix}` })
      .getByText(`Ping ${suffix}`),
  ).toBeVisible();

  await collectionAction(page, colName, "Duplicate");
  await expect(
    tree.getByRole("button", { name: `Collapse collection ${colName} (copy)` }),
  ).toBeVisible();

  await collectionAction(page, `${colName} (copy)`, "Delete");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(
    tree.getByRole("button", { name: `Collapse collection ${colName} (copy)` }),
  ).toHaveCount(0);
});

test("cURL import opens a populated request", async ({ page }) => {
  await gotoClient(page);
  await page.getByRole("button", { name: "Import" }).click();
  await page
    .getByLabel("cURL command")
    .fill(`curl -X PATCH '${ECHO}/items/7?x=1' -H 'X-Trace: t1' --data-raw '{"a":1}'`);
  await page.getByRole("button", { name: "Import as new request" }).click();
  await expect(page.getByLabel("Request URL")).toHaveValue(`${ECHO}/items/7?x=1`);
  await expect(page.getByLabel("HTTP method")).toHaveText("PATCH");
  await page.getByRole("button", { name: "Send" }).click();
  const echoed = await echoJson(page);
  expect(echoed.method).toBe("PATCH");
  expect(echoed.headers["x-trace"]).toBe("t1");
});

test("conflicting edits are detected and can be resolved", async ({ page }) => {
  await gotoClient(page);
  const suffix = Date.now().toString(36);
  const colName = `Conflict ${suffix}`;
  await createCollection(page, colName);
  await collectionAction(page, colName, "Add request");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

  // Someone else saves a newer version via the API.
  const tabs = await page.evaluate(() => document.title);
  void tabs;
  const tree = await page.request.get(`/api/workspaces/${page.url().split("/w/")[1]}/collections`);
  const reqs = (await tree.json()) as {
    requests: { id: string; name: string; collectionId: string }[];
    collections: { id: string; name: string }[];
  };
  const col = reqs.collections.find((c) => c.name === colName)!;
  const r = reqs.requests.find((x) => x.collectionId === col.id)!;
  const current = await (await page.request.get(`/api/requests/${r.id}`)).json();
  const res = await page.request.patch(`/api/requests/${r.id}`, {
    headers: { origin: new URL(page.url()).origin },
    data: { name: "Changed by teammate", expectedVersion: current.request.version },
  });
  expect(res.ok()).toBe(true);

  // Our edit conflicts.
  await page.getByLabel("Request URL").fill(`${ECHO}/mine`);
  await expect(page.getByText(/Someone else saved a newer version/)).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Discard mine, load theirs" }).click();
  await expect(page.getByLabel("Request name")).toHaveValue("Changed by teammate");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});
