# Team Collaboration

## Organizations

Any user can create organizations (workspace switcher → New organization) and belong to many.
A new organization gets a **General** workspace. The organization page has Members,
Workspaces, Activity (owners/admins) and Settings (name, logo URL, ownership transfer,
delete or leave).

## Roles

| Capability                                | Owner |        Admin         |    Editor    |    Viewer    |
| ----------------------------------------- | :---: | :------------------: | :----------: | :----------: |
| See organization, members                 |   ✓   |          ✓           |      ✓       |      ✓       |
| Rename organization, logo                 |   ✓   |          ✓           |              |              |
| Invite / remove members, change roles     |   ✓   | ✓ (lower roles only) |              |              |
| Create workspaces                         |   ✓   |          ✓           |              |              |
| Delete workspaces                         |   ✓   |                      |              |              |
| View activity                             |   ✓   |          ✓           |              |              |
| Transfer ownership, delete organization   |   ✓   |                      |              |              |
| Access every org workspace                |   ✓   |          ✓           | invited only | invited only |
| Edit collections/requests/environments    |   ✓   |          ✓           |      ✓       |              |
| Read secret values and stored credentials |   ✓   |          ✓           |      ✓       |              |
| Execute requests                          |   ✓   |          ✓           |      ✓       |      ✓       |

A member's workspace role can never exceed their organization role. Authorization is enforced
on the server for every request (see `docs/features/workspaces.md`).

## Invitations

- Owners/admins invite by email with a role (admins can invite editors and viewers) and
  optional workspace access.
- The token is 32 random bytes; only its SHA-256 hash is stored. Invitations expire after
  7 days. There can be only one pending invitation per email per organization (enforced by a
  unique key). Invitations can be revoked.
- With SMTP configured the link is emailed; otherwise the inviter sees the link to share
  (the UI never claims an email was sent).
- Accepting or declining requires being signed in with the **invited, verified** email
  address. Acceptance is atomic and single-use.

## Workspace membership

Workspace Settings → Members (organization workspaces): grant Editor/Viewer access to org
members or remove it. Owners/admins have implicit access.

## Ownership transfer

Owner chooses a member and types the organization name; the target becomes Owner and the
previous owner becomes Admin in one transaction (guarded against concurrent changes).

## Activity log

Created, updated, deleted, moved, imported, exported, invited, accepted, role changes,
transfers, backups and restores are recorded with actor and time — never secret values.
