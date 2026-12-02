import type { KeyValue } from "./schema";

/**
 * URL helpers that work on templates such as `{{base_url}}/users?page={{page}}`, which the
 * WHATWG URL parser cannot handle. They never decode or re-encode user text except where
 * stated, so the editor round-trips exactly.
 */

export interface SplitUrl {
  base: string;
  query: string | null;
  hash: string | null;
}

export function splitUrl(url: string): SplitUrl {
  let rest = url;
  let hash: string | null = null;
  const h = rest.indexOf("#");
  if (h >= 0) {
    hash = rest.slice(h + 1);
    rest = rest.slice(0, h);
  }
  const q = rest.indexOf("?");
  if (q < 0) return { base: rest, query: null, hash };
  return { base: rest.slice(0, q), query: rest.slice(q + 1), hash };
}

/** Parses the query string of a URL template into raw (not decoded) key/value pairs. */
export function parseQuery(query: string | null): { key: string; value: string }[] {
  if (query === null || query === "") return [];
  return query.split("&").map((pair) => {
    const eq = pair.indexOf("=");
    return eq < 0
      ? { key: pair, value: "" }
      : { key: pair.slice(0, eq), value: pair.slice(eq + 1) };
  });
}

/**
 * Rebuilds a URL template from its base and the enabled params (raw text, not encoded).
 * Disabled params are omitted from the URL but kept in the editor.
 */
export function buildUrlFromParams(url: string, params: KeyValue[]): string {
  const { base, hash } = splitUrl(url);
  const enabled = params.filter((p) => p.enabled && (p.key !== "" || p.value !== ""));
  const query = enabled.map((p) =>
    p.value === "" && !p.key.includes("=") ? p.key : `${p.key}=${p.value}`,
  );
  let out = base;
  if (enabled.length > 0) out += `?${query.join("&")}`;
  if (hash !== null) out += `#${hash}`;
  return out;
}

/**
 * Syncs params from an edited URL: enabled params are replaced by the URL's query pairs
 * (reusing ids by position), disabled params are preserved after them.
 */
export function syncParamsFromUrl(
  url: string,
  current: KeyValue[],
  newId: () => string,
): KeyValue[] {
  const pairs = parseQuery(splitUrl(url).query);
  const enabled = current.filter((p) => p.enabled);
  const disabled = current.filter((p) => !p.enabled);
  const next = pairs.map((pair, i) => {
    const prev = enabled[i];
    return {
      id: prev?.id ?? newId(),
      key: pair.key,
      value: pair.value,
      enabled: true,
      ...(prev?.description ? { description: prev.description } : {}),
    };
  });
  return [...next, ...disabled];
}

/** Characters that must be percent-encoded inside a query component. */
function encodeQueryComponent(s: string): string {
  // Encode, but keep already-valid percent escapes intact so pre-encoded input round-trips.
  return s.replace(/%(?![0-9A-Fa-f]{2})|[^A-Za-z0-9\-._~!$'()*+,;:@/?%]/g, (c) =>
    c === "%" ? "%25" : encodeURIComponent(c),
  );
}

/**
 * Produces the final absolute URL to send (after variable resolution): validates scheme,
 * percent-encodes query components that need it, and appends extra query pairs
 * (e.g. an API key sent as a query parameter).
 */
export function finalizeUrl(
  resolvedUrl: string,
  extraQuery: { key: string; value: string }[] = [],
): { ok: true; url: string } | { ok: false; error: string } {
  let raw = resolvedUrl.trim();
  if (raw === "") return { ok: false, error: "Enter a request URL" };
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) raw = `http://${raw}`;
  const { base, query } = splitUrl(raw);

  const parts: string[] = [];
  if (query !== null && query !== "") {
    for (const pair of query.split("&")) {
      const eq = pair.indexOf("=");
      parts.push(
        eq < 0
          ? encodeQueryComponent(pair)
          : `${encodeQueryComponent(pair.slice(0, eq))}=${encodeQueryComponent(pair.slice(eq + 1))}`,
      );
    }
  }
  for (const p of extraQuery) {
    parts.push(`${encodeQueryComponent(p.key)}=${encodeQueryComponent(p.value)}`);
  }
  const candidate = parts.length ? `${base}?${parts.join("&")}` : base;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: `Invalid URL: ${resolvedUrl}` };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: `Unsupported protocol "${parsed.protocol}" — use http:// or https://`,
    };
  }
  if (!parsed.hostname) return { ok: false, error: "URL has no host" };
  return { ok: true, url: parsed.toString() };
}
