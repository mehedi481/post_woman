# Request Execution

All outbound traffic goes through the execution service (`apps/execution`); the browser never
calls target APIs directly, so CORS does not apply and network security is enforced centrally.

## Pipeline (`apps/web/src/server/execution/run.ts`)

1. **Authorize**: `request:execute` on the workspace (viewers may execute).
2. **Restore hidden credentials**: users without `secret:read` receive `••••••••` placeholders
   for stored credentials; the server substitutes the stored values.
3. **Pre-request scripts**: collection → folders (outer → inner) → request, in the sandbox.
   They may change method, URL, headers, raw body and variables.
4. **Variables**: `{{name}}` resolved with precedence Global < Collection < Environment <
   Local (script-set). Current values (per user) override initial values. Dynamic variables:
   `{{$guid}}`, `{{$randomUUID}}`, `{{$timestamp}}`, `{{$timestampMs}}`, `{{$isoTimestamp}}`,
   `{{$randomInt}}`, `{{$randomString}}`, `{{$randomEmail}}`, `{{$randomBoolean}}`.
   Unresolved names are sent literally and reported as a warning.
5. **Auth**: request auth, or for "Inherit" the nearest folder, then the collection.
   Bearer / Basic (UTF-8 Base64) / API key (header or query) / custom headers.
6. **Build** (`packages/shared/src/http/build.ts`): header-injection checks, generated headers
   (User-Agent, Accept, Content-Type, Authorization) that manual headers override, URL
   encoding, body encoding (raw, urlencoded, multipart, binary).
7. **Cookies & proxy**: the user's cookie jar for this workspace and the workspace proxy.
8. **Execute** (`apps/execution/src/modules/http/executor.ts`), see below.
9. **Persist cookies** set by the response.
10. **Test scripts** with the response; results and console output are returned.
11. **Persist variable changes** from scripts (current values), **mask secrets** in echoes for
    users without secret access, **record history** (encrypted snapshot + test results).

## Executor guarantees

| Concern       | Behavior                                                                                                                                                                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schemes       | `http:` / `https:` only (`ws:`/`wss:` for WebSockets)                                                                                                                                                                                              |
| SSRF          | Every resolved address must be globally routable unicast; loopback, RFC1918, CGNAT, link-local, ULA, multicast, reserved, IPv4-mapped variants and cloud metadata addresses are refused. The checked address is the one connected to (pinned DNS). |
| Redirects     | Followed manually, max configurable (0–20, default 10), loop detection, every hop revalidated, `Authorization`/`Cookie` stripped on cross-origin hops, 303 (and 301/302 for POST) become GET without body                                          |
| Timeouts      | Per request (100 ms – 300 s, default 30 s) covering all hops                                                                                                                                                                                       |
| Cancellation  | Browser abort → web aborts upstream fetch → executor sees socket close → Undici abort                                                                                                                                                              |
| Response size | Capped (default 10 MB), body truncated with a `truncated` flag                                                                                                                                                                                     |
| TLS           | Verification on by default; disabling it per request shows a warning                                                                                                                                                                               |
| Proxy         | Workspace-level HTTP(S) proxy with optional Basic credentials (encrypted at rest)                                                                                                                                                                  |
| Rate limits   | Per user: 120 executions/min and 10 concurrent (configurable)                                                                                                                                                                                      |
| Logging       | Host, status and duration only — never paths, queries, headers or bodies                                                                                                                                                                           |

Self-hosters who need to reach internal APIs can set `EXECUTION_ALLOW_PRIVATE_NETWORKS=true`
or `EXECUTION_ALLOWED_CIDRS`; metadata and link-local addresses stay blocked.

## Response viewer

Status, time, size, content type, redirect chain; Pretty (Monaco, folding, search), Raw,
Preview (HTML in a sandboxed `srcdoc` iframe with scripts disabled; images), JSON Tree (search,
expand/collapse, copy JSON path), headers table, cookies set, test results, copy and download.
