# POST_WOMAN User Guide

## Getting started

1. **Create an account** and sign in. You get a private workspace called _My Workspace_.
2. Click **New request** (or **+** in the tab bar), enter a URL, press **Enter** or
   **Ctrl/⌘ + Enter** to send.
3. The response appears below (toggle the layout to see it side by side).

## Requests

- **Method and URL**: `{{variables}}` are allowed anywhere. Query parameters stay in sync with
  the Params tab; disabled params are kept but not sent.
- **Authorization**: Inherit, None, Bearer, Basic, API key (header or query), or custom headers.
- **Headers**: add/disable/describe headers, or use Bulk edit. Generated headers are listed
  separately; a header you add with the same name replaces it.
- **Body**: None, Raw (JSON, Text, JavaScript, HTML, XML), x-www-form-urlencoded, form-data
  (text and files), Binary. Files are sent from memory and never saved.
- **Settings**: timeout, redirects, maximum redirects, SSL verification.
- **Pre-request / Tests**: JavaScript scripts (see _Scripting_).
- **Shortcuts**: Ctrl/⌘ + Enter send, Ctrl/⌘ + S save, Alt + T new tab, Alt + W close tab.

## Collections

Use the sidebar to create collections, folders and requests; drag items to move or reorder
them; right-click or use **…** for rename, duplicate, delete, settings, run, and export. Saved
requests save automatically; the header shows _Saved_, _Saving…_, _Unsaved changes_ or a
conflict if a teammate saved first. **History** in the request header shows previous versions.

## Environments and variables

Open **Environments** to manage Globals and environments, then pick the active environment in
the sidebar. Initial values are shared with the workspace; current values are only yours.
Mark sensitive variables as **Secret** (encrypted, masked, hidden from viewers). Precedence:
Global < Collection < Environment < script-local.

## Scripting and tests

```javascript
test("Status code should be 200", () => {
  expect(response.status).toBe(200);
});
pw.environment.set("token", response.json().token);
```

Results and console output appear in the response **Tests** tab. Run a whole collection or
folder from its menu with **Run**.

## Import and export

Sidebar → **Import**: paste a cURL command, or upload a POST_WOMAN or Postman collection.
Collection menu → **Export** or **Export as Postman** (secrets are left out). Workspace
Settings → **Data** creates full backups and restores them (with a preview first).

## Cookies, proxy, WebSocket

- Cookies set by responses are stored for you in this workspace; **Manage cookies** in the
  response Cookies tab.
- Workspace Settings → **Proxy** routes requests through an HTTP(S) proxy.
- **WebSocket** in the sidebar opens a WebSocket client.

## Teams

Workspace switcher → **New organization**. On the organization page invite people by email
with a role (Admin, Editor, Viewer) and choose which workspaces they can use. Editors change
shared collections and environments; viewers can browse and send requests but cannot change
shared resources or see secret values.

## Security notes

Requests are sent from the POST_WOMAN server, not your browser. For safety the server refuses
private and internal addresses unless the administrator allows them.
