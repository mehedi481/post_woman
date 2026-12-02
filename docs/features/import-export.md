# Import, Export, Backup and Restore

All imports are validated with Zod before anything is written and are applied in one
transaction (all or nothing). Limits: 20 MB per file (50 MB for backups), 5 000 items per
collection, 16 folder levels.

## cURL import

Sidebar → Import → cURL. Supports URL, `-X`, `-H`, `-d/--data/--data-raw/--data-binary/
--data-urlencode`, `-F/--form`, `-u`, `--oauth2-bearer`, `-b` (inline cookies), `-A`, `-e`, `-G`,
`-I`, `-L`, `--max-redirs`, `-k`, `-m`, ANSI-C quoting and line continuations. `Authorization:
Bearer …` becomes Bearer auth. Unsupported options and file references are listed as warnings.

## Native collection format (`post_woman/collection`, version 1)

```json
{
  "format": "post_woman/collection",
  "version": 1,
  "exportedAt": "2026-12-02T00:00:00.000Z",
  "secretsIncluded": false,
  "collection": {
    "name": "Orders API",
    "description": "optional",
    "auth": { "type": "bearer", "token": "" },
    "scripts": { "preRequest": "", "test": "" },
    "variables": [
      { "key": "base", "value": "https://api.example.com", "isSecret": false, "enabled": true }
    ],
    "items": [
      {
        "type": "folder",
        "name": "Orders",
        "items": [
          {
            "type": "request",
            "name": "List orders",
            "request": {
              "method": "GET",
              "url": "{{base}}/orders",
              "params": [],
              "headers": [],
              "body": { "mode": "none" },
              "auth": { "type": "inherit" },
              "settings": {
                "timeoutMs": 30000,
                "followRedirects": true,
                "maxRedirects": 10,
                "verifySsl": true
              },
              "scripts": { "preRequest": "", "test": "" }
            }
          }
        ]
      }
    ]
  }
}
```

By default exports **omit secrets**: secret variable values and auth credentials are empty
strings. Users with secret access can include them (workspace backup option).

## Postman

- **Import**: Collection v2.0 and v2.1 — folders, requests, headers, query params (including
  disabled), raw/urlencoded/form-data/file/GraphQL bodies, noauth/bearer/basic/apikey auth at
  collection/folder/request level, collection variables, pre-request and test scripts. Other
  auth types, file contents and unknown body modes are reported as warnings.
- **Export**: collection menu → Export as Postman (v2.1). Custom auth headers become request
  headers.

## Workspace backup (`post_woman/backup`, version 1)

Workspace Settings → Data → **Download backup**: every collection (folders, requests, scripts,
auth), every environment and variable. Optionally include secret values (plain text in the
file — store it safely).

**Restore**: choose a file → the server validates it and shows a preview (collections,
request/folder counts, environments) without writing → choose **Add alongside existing data**
or **Replace** (requires typing the workspace name; soft-deletes existing collections and
environments). Backups from a newer format version are refused with an upgrade message.
