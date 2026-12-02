# Scripting and Testing

Scripts are JavaScript, run in the execution service inside QuickJS compiled to WebAssembly
(ADR-018): no filesystem, network, timers or Node APIs; 32 MB memory, 3 s per phase; one
script's error doesn't stop the next.

Order: collection → folders (outer → inner) → request, for both pre-request and test scripts.

## API

| API                                                      | Notes                                                                                                                                                                                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `test(name, fn)` / `pw.test` / `pm.test`                 | Records pass/fail; failures show the assertion message                                                                                                                                                                                                             |
| `expect(value)` / `pw.expect`                            | `toBe`, `toEqual`, `toBeDefined`, `toBeUndefined`, `toBeNull`, `toBeTruthy`, `toBeFalsy`, `toBeGreaterThan(OrEqual)`, `toBeLessThan(OrEqual)`, `toContain`, `toMatch`, `toHaveLength`, `toHaveProperty(path, value?)`, `toBeOneOf`, `toBeInstanceOf`, and `.not.*` |
| `response` / `pw.response`                               | `status`, `code`, `statusText`, `responseTime`, `size`, `headers.get/has/toObject`, `text()`, `json()` (tests only)                                                                                                                                                |
| `request` / `pw.request`                                 | `method`, `url`, `headers.get/set/add/remove/upsert/toObject`, `body` — writable in pre-request scripts                                                                                                                                                            |
| `pw.variables`                                           | `get` (resolves across all scopes by precedence), `set`/`unset` (local, this run), `replaceIn(text)`                                                                                                                                                               |
| `pw.environment`, `pw.collectionVariables`, `pw.globals` | `get`, `has`, `set`, `unset`, `toObject`                                                                                                                                                                                                                           |
| `console.log/info/warn/error`                            | Shown in the Tests panel                                                                                                                                                                                                                                           |

`pm` is an alias of `pw` for common Postman scripts. Unsupported Postman APIs (e.g.
`pm.sendRequest`, `pm.response.to.have…` chai chains) fail at run time with a clear error.

## Variable writes

`set` on environment/collection/global stores **your current value** (private, encrypted). If
the variable doesn't exist it is created when you have write access; otherwise the value only
applies to this run (a warning explains this). `unset` clears your current value.

## Example

```javascript
test("Status code should be 200", () => {
  expect(response.status).toBe(200);
});

test("Response should contain user data", () => {
  expect(response.json().id).toBeDefined();
});

pw.environment.set("userId", String(response.json().id));
```

## Collection runner

Collection or folder menu → **Run**. Requests run sequentially in tree order with the active
environment; variables written by scripts carry over (as current values). The summary shows
requests completed, tests passed/failed, errors and total time, with per-request details; the
run can be stopped.
