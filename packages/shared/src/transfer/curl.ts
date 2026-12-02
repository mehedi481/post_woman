import {
  emptyRequestDraft,
  HTTP_METHODS,
  type HttpMethod,
  type KeyValue,
  type MultipartField,
  type RequestDraft,
} from "../http/schema";
import { syncParamsFromUrl } from "../http/url";

/**
 * Converts a cURL command into a request draft. Supports the options commonly produced by
 * browser devtools and API docs; unsupported options are reported as warnings.
 */

export type CurlImportResult =
  { ok: true; draft: RequestDraft; warnings: string[] } | { ok: false; error: string };

/** POSIX-ish shell tokenizer: quotes, escapes, $'...' strings and line continuations. */
export function tokenizeShell(input: string): string[] {
  const s = input.replace(/\\\r?\n/g, " ").replace(/\^\r?\n/g, " ");
  const out: string[] = [];
  let cur = "";
  let inToken = false;
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) throw new Error("Unterminated single quote");
      cur += s.slice(i + 1, end);
      inToken = true;
      i = end + 1;
    } else if (c === "$" && s[i + 1] === "'") {
      i += 2;
      while (i < s.length && s[i] !== "'") {
        if (s[i] === "\\" && i + 1 < s.length) {
          const n = s[i + 1]!;
          const map: Record<string, string> = {
            n: "\n",
            t: "\t",
            r: "\r",
            "\\": "\\",
            "'": "'",
            '"': '"',
            "0": "\0",
          };
          if (n === "x" && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 2, i + 4))) {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 4), 16));
            i += 4;
            continue;
          }
          if (n === "u" && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
            i += 6;
            continue;
          }
          cur += map[n] ?? n;
          i += 2;
        } else {
          cur += s[i];
          i++;
        }
      }
      if (i >= s.length) throw new Error("Unterminated $'...' string");
      inToken = true;
      i++;
    } else if (c === '"') {
      i++;
      while (i < s.length && s[i] !== '"') {
        if (s[i] === "\\" && i + 1 < s.length && '"\\$`'.includes(s[i + 1]!)) {
          cur += s[i + 1];
          i += 2;
        } else {
          cur += s[i];
          i++;
        }
      }
      if (i >= s.length) throw new Error("Unterminated double quote");
      inToken = true;
      i++;
    } else if (c === "\\" && i + 1 < s.length) {
      cur += s[i + 1];
      inToken = true;
      i += 2;
    } else if (/\s/.test(c)) {
      if (inToken) out.push(cur);
      cur = "";
      inToken = false;
      i++;
    } else {
      cur += c;
      inToken = true;
      i++;
    }
  }
  if (inToken) out.push(cur);
  return out;
}

const VALUE_OPTIONS = new Set([
  "-X",
  "--request",
  "-H",
  "--header",
  "-d",
  "--data",
  "--data-raw",
  "--data-binary",
  "--data-ascii",
  "--data-urlencode",
  "-F",
  "--form",
  "--form-string",
  "-u",
  "--user",
  "-b",
  "--cookie",
  "-A",
  "--user-agent",
  "-e",
  "--referer",
  "--url",
  "-m",
  "--max-time",
  "--connect-timeout",
  "--max-redirs",
  "-o",
  "--output",
  "-w",
  "--write-out",
  "--retry",
  "-x",
  "--proxy",
  "--oauth2-bearer",
  "-c",
  "--cookie-jar",
  "--cacert",
  "--cert",
  "--key",
  "-T",
  "--upload-file",
  "--resolve",
]);
const IGNORED_FLAGS = new Set([
  "--compressed",
  "-s",
  "--silent",
  "-S",
  "--show-error",
  "-v",
  "--verbose",
  "-i",
  "--include",
  "--http1.1",
  "--http2",
  "--http1.0",
  "-f",
  "--fail",
  "-#",
  "--progress-bar",
  "-N",
  "--no-buffer",
  "--globoff",
  "-g",
  "--no-keepalive",
  "-sS",
  "-Ss",
]);
const IGNORED_WITH_VALUE = new Set([
  "-o",
  "--output",
  "-w",
  "--write-out",
  "--retry",
  "--connect-timeout",
  "-c",
  "--cookie-jar",
]);

let counter = 0;
const nid = () => `curl${Date.now().toString(36)}${(counter++).toString(36)}`;

function kv(key: string, value: string): KeyValue {
  return { id: nid(), key, value, enabled: true };
}

export function parseCurl(command: string): CurlImportResult {
  let tokens: string[];
  try {
    tokens = tokenizeShell(command.trim());
  } catch (err) {
    return { ok: false, error: `Could not parse the command: ${(err as Error).message}` };
  }
  if (tokens[0] === "$") tokens.shift();
  if (tokens[0] !== "curl" && !tokens[0]?.endsWith("/curl")) {
    return { ok: false, error: "The command must start with curl" };
  }
  tokens.shift();

  const warnings: string[] = [];
  const draft = emptyRequestDraft();
  draft.auth = { type: "none" };
  let method: string | null = null;
  let url: string | null = null;
  const headers: KeyValue[] = [];
  const data: { value: string; urlencode: boolean; binary: boolean }[] = [];
  const form: MultipartField[] = [];
  let forceGet = false;
  let head = false;

  for (let i = 0; i < tokens.length; i++) {
    let tok = tokens[i]!;
    let value: string | undefined;
    // --opt=value form
    if (tok.startsWith("--") && tok.includes("=")) {
      const eq = tok.indexOf("=");
      value = tok.slice(eq + 1);
      tok = tok.slice(0, eq);
    } else if (
      /^-[A-Za-z]./.test(tok) &&
      VALUE_OPTIONS.has(tok.slice(0, 2)) &&
      !tok.startsWith("--")
    ) {
      // -XPOST / -H'x: y' attached form
      value = tok.slice(2);
      tok = tok.slice(0, 2);
    }
    const takeValue = () => {
      if (value !== undefined) return value;
      const v = tokens[++i];
      if (v === undefined) throw new Error(`Option ${tok} requires a value`);
      return v;
    };

    try {
      if (!tok.startsWith("-") || tok === "-") {
        if (url === null) url = tok;
        else warnings.push(`Extra argument "${tok}" ignored`);
        continue;
      }
      switch (tok) {
        case "-X":
        case "--request":
          method = takeValue().toUpperCase();
          break;
        case "--url":
          url = takeValue();
          break;
        case "-H":
        case "--header": {
          const h = takeValue();
          const idx = h.indexOf(":");
          if (idx <= 0) {
            warnings.push(`Malformed header "${h}" ignored`);
            break;
          }
          headers.push(kv(h.slice(0, idx).trim(), h.slice(idx + 1).trim()));
          break;
        }
        case "-d":
        case "--data":
        case "--data-ascii":
        case "--data-raw":
          data.push({ value: takeValue(), urlencode: false, binary: false });
          break;
        case "--data-binary": {
          const v = takeValue();
          if (v.startsWith("@"))
            warnings.push(
              `File reference "${v}" cannot be read in the browser; select the file in the Body tab`,
            );
          data.push({ value: v.startsWith("@") ? "" : v, urlencode: false, binary: true });
          break;
        }
        case "--data-urlencode":
          data.push({ value: takeValue(), urlencode: true, binary: false });
          break;
        case "-F":
        case "--form":
        case "--form-string": {
          const f = takeValue();
          const idx = f.indexOf("=");
          if (idx <= 0) {
            warnings.push(`Malformed form field "${f}" ignored`);
            break;
          }
          const key = f.slice(0, idx);
          const val = f.slice(idx + 1);
          if (tok !== "--form-string" && val.startsWith("@")) {
            const fileName = val.slice(1).split(";")[0]!.split("/").pop() ?? "file";
            form.push({
              id: nid(),
              key,
              value: "",
              enabled: true,
              type: "file",
              file: { name: fileName, contentType: "application/octet-stream", size: 0 },
            });
            warnings.push(`Form file "${fileName}" must be selected again in the Body tab`);
          } else {
            form.push({
              id: nid(),
              key,
              value: val.replace(/^<.*$/, ""),
              enabled: true,
              type: "text",
              file: null,
            });
          }
          break;
        }
        case "-u":
        case "--user": {
          const v = takeValue();
          const idx = v.indexOf(":");
          draft.auth = {
            type: "basic",
            username: idx < 0 ? v : v.slice(0, idx),
            password: idx < 0 ? "" : v.slice(idx + 1),
          };
          break;
        }
        case "--oauth2-bearer":
          draft.auth = { type: "bearer", token: takeValue() };
          break;
        case "-b":
        case "--cookie": {
          const v = takeValue();
          if (v.includes("=")) headers.push(kv("Cookie", v));
          else warnings.push(`Cookie file "${v}" cannot be read; cookies were not imported`);
          break;
        }
        case "-A":
        case "--user-agent":
          headers.push(kv("User-Agent", takeValue()));
          break;
        case "-e":
        case "--referer":
          headers.push(kv("Referer", takeValue()));
          break;
        case "-G":
        case "--get":
          forceGet = true;
          break;
        case "-I":
        case "--head":
          head = true;
          break;
        case "-L":
        case "--location":
          draft.settings.followRedirects = true;
          break;
        case "--max-redirs":
          draft.settings.maxRedirects = Math.min(Math.max(Number(takeValue()) || 0, 0), 20);
          break;
        case "-k":
        case "--insecure":
          draft.settings.verifySsl = false;
          warnings.push("SSL verification is disabled (-k)");
          break;
        case "-m":
        case "--max-time": {
          const secs = Number(takeValue());
          if (Number.isFinite(secs) && secs > 0)
            draft.settings.timeoutMs = Math.min(Math.round(secs * 1000), 300_000);
          break;
        }
        default:
          if (IGNORED_FLAGS.has(tok)) break;
          if (IGNORED_WITH_VALUE.has(tok)) {
            takeValue();
            break;
          }
          if (VALUE_OPTIONS.has(tok)) {
            takeValue();
            warnings.push(`Unsupported option ${tok} ignored`);
          } else {
            warnings.push(`Unsupported option ${tok} ignored`);
          }
      }
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }

  if (!url) return { ok: false, error: "No URL found in the cURL command" };

  // Authorization: Bearer → bearer auth
  const authIdx = headers.findIndex(
    (h) => h.key.toLowerCase() === "authorization" && /^bearer\s+/i.test(h.value),
  );
  if (authIdx >= 0 && draft.auth.type === "none") {
    draft.auth = { type: "bearer", token: headers[authIdx]!.value.replace(/^bearer\s+/i, "") };
    headers.splice(authIdx, 1);
  }

  const contentType =
    headers.find((h) => h.key.toLowerCase() === "content-type")?.value.toLowerCase() ?? "";

  if (forceGet && data.length) {
    const qs = data.map((d) => (d.urlencode ? encodeUrlencodeArg(d.value) : d.value)).join("&");
    url += (url.includes("?") ? "&" : "?") + qs;
  } else if (form.length) {
    draft.body = { mode: "multipart", fields: form };
    const i = headers.findIndex((h) => h.key.toLowerCase() === "content-type");
    if (i >= 0) headers.splice(i, 1); // boundary is generated on send
  } else if (data.length) {
    const isForm =
      (contentType === "" || contentType.includes("x-www-form-urlencoded")) &&
      data.every((d) => !d.binary);
    const joined = data.map((d) => (d.urlencode ? encodeUrlencodeArg(d.value) : d.value)).join("&");
    if (isForm && /^[^=&]+=[^&]*(&[^=&]+=[^&]*)*$/.test(joined)) {
      draft.body = {
        mode: "urlencoded",
        fields: joined.split("&").map((pair) => {
          const eq = pair.indexOf("=");
          return kv(safeDecode(pair.slice(0, eq)), safeDecode(pair.slice(eq + 1)));
        }),
      };
      const i = headers.findIndex((h) => h.key.toLowerCase() === "content-type");
      if (i >= 0) headers.splice(i, 1);
    } else {
      const language =
        contentType.includes("json") || /^\s*[[{]/.test(joined)
          ? "json"
          : contentType.includes("xml")
            ? "xml"
            : contentType.includes("html")
              ? "html"
              : "text";
      draft.body = { mode: "raw", language, content: joined };
      // Keep an explicit Content-Type header only if it differs from what the language implies.
      if (language === "json" && contentType.startsWith("application/json")) {
        const i = headers.findIndex((h) => h.key.toLowerCase() === "content-type");
        if (i >= 0 && headers[i]!.value.toLowerCase() === "application/json") headers.splice(i, 1);
      }
    }
  }

  let m =
    method ?? (head ? "HEAD" : forceGet ? "GET" : data.length || form.length ? "POST" : "GET");
  if (!(HTTP_METHODS as readonly string[]).includes(m)) {
    warnings.push(`Method ${m} is not supported; using GET`);
    m = "GET";
  }
  draft.method = m as HttpMethod;
  draft.url = url;
  draft.params = syncParamsFromUrl(url, [], nid);
  draft.headers = headers;
  return { ok: true, draft, warnings };
}

function encodeUrlencodeArg(v: string): string {
  const eq = v.indexOf("=");
  if (eq < 0) return encodeURIComponent(v);
  return `${v.slice(0, eq)}=${encodeURIComponent(v.slice(eq + 1))}`;
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
}
