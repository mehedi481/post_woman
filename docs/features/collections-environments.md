# Collections, Environments and History

## Collections

Workspace → Collection → Folder (nested up to 16 levels) → Request. Operations: create,
rename, duplicate (collections and requests), delete (soft), move/reorder by drag-and-drop
(cycle prevention for folders), search, collection/folder settings (description, inheritable
auth, scripts, collection variables), run collection/folder, export (native or Postman).

## Saving and auto-save

- Unsaved tabs: **Save** (Ctrl/⌘ + S) chooses collection and folder.
- Saved tabs auto-save 800 ms after the last edit. Status: Saved / Unsaved changes / Saving… /
  Save failed (Retry) / Conflict.
- Network or server errors retry after 2 s, 5 s, 10 s, then show "Save failed" while keeping
  the edits locally.
- Every update carries `expectedVersion`; if a teammate saved first the server answers 409 and
  the tab shows **Discard mine, load theirs** or **Overwrite with mine**. Nothing is
  overwritten silently.
- Open tabs, drafts, the active environment and the layout are stored in **IndexedDB** per
  user and workspace, so they survive reloads and connectivity problems. Selected files are
  never stored (they must be selected again).
- In shared workspaces, the tree refreshes every 15 s and unedited open requests reload when a
  teammate saves a newer version.

## Change history

Saves create encrypted snapshots (`request_version`) — at most one per 5 minutes per author, or
immediately when the author changes. **History** in the request header lists versions, shows
their content (credentials hidden from users without secret access) and restores one as a new
version.

## Environments and variables

- Each workspace has one **Globals** environment plus any number of environments.
- Variables have a shared **initial value** and a private **current value** (per user,
  encrypted). Secret variables are encrypted at rest, masked in the UI, hidden from viewers,
  and masked in request echoes and script output for users without secret access.
- Viewers can set their own current values but cannot change shared values.

## Request history

Every execution (except cancelled ones) is recorded per user and workspace: method, URL (secret
values masked), status or error code, duration, size, test results, and an encrypted snapshot
used to reopen the request. The newest 200 entries are kept. History is private even in shared
workspaces.

## Cookie manager

Server-side jar per user **and** workspace (values encrypted). Cookies from `Set-Cookie` are
stored automatically and sent on matching requests (domain, path, `Secure`, expiry). The
manager can add, edit, delete and clear cookies (all or per domain).
