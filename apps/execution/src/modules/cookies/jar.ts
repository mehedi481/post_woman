import type { CookieRecord } from "@post-woman/shared";

/**
 * Minimal RFC 6265 cookie handling. The executor is stateless: it receives the caller's
 * cookies for the workspace, applies matching ones per hop, and returns cookies set by
 * responses for the web app to persist (per user + workspace).
 */

function canonicalDomain(d: string): string {
  return d.trim().replace(/^\./, "").toLowerCase();
}

export function domainMatches(host: string, cookie: CookieRecord): boolean {
  const h = host.toLowerCase();
  const d = canonicalDomain(cookie.domain);
  if (cookie.hostOnly) return h === d;
  return h === d || h.endsWith(`.${d}`);
}

export function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (requestPath === cookiePath) return true;
  if (requestPath.startsWith(cookiePath)) {
    return cookiePath.endsWith("/") || requestPath[cookiePath.length] === "/";
  }
  return false;
}

function defaultPath(url: URL): string {
  const p = url.pathname;
  if (!p.startsWith("/") || p === "/") return "/";
  const idx = p.lastIndexOf("/");
  return idx === 0 ? "/" : p.slice(0, idx);
}

export function isExpired(c: CookieRecord, now = Date.now()): boolean {
  return c.expiresAt !== null && new Date(c.expiresAt).getTime() <= now;
}

/** Builds the Cookie header value for a URL, or null if nothing matches. */
export function cookieHeaderFor(
  url: URL,
  cookies: CookieRecord[],
  now = Date.now(),
): string | null {
  const matching = cookies
    .filter(
      (c) =>
        !isExpired(c, now) &&
        domainMatches(url.hostname, c) &&
        pathMatches(url.pathname || "/", c.path) &&
        (!c.secure || url.protocol === "https:" || url.protocol === "wss:"),
    )
    // Longer paths first (RFC 6265 §5.4).
    .sort((a, b) => b.path.length - a.path.length);
  if (matching.length === 0) return null;
  return matching.map((c) => `${c.name}=${c.value}`).join("; ");
}

/** Parses one Set-Cookie header in the context of the response URL. Returns null if rejected. */
export function parseSetCookie(header: string, url: URL, now = Date.now()): CookieRecord | null {
  const [pair, ...attrs] = header.split(";");
  if (!pair) return null;
  const eq = pair.indexOf("=");
  if (eq <= 0) return null;
  const name = pair.slice(0, eq).trim();
  const value = pair.slice(eq + 1).trim();
  if (!name) return null;

  let domain: string | null = null;
  let path: string | null = null;
  let expiresAt: string | null = null;
  let maxAgeSet = false;
  let secure = false;
  let httpOnly = false;
  let sameSite: CookieRecord["sameSite"] = null;

  for (const raw of attrs) {
    const i = raw.indexOf("=");
    const k = (i < 0 ? raw : raw.slice(0, i)).trim().toLowerCase();
    const v = i < 0 ? "" : raw.slice(i + 1).trim();
    if (k === "domain" && v) domain = canonicalDomain(v);
    else if (k === "path" && v.startsWith("/")) path = v;
    else if (k === "max-age" && /^-?\d+$/.test(v)) {
      maxAgeSet = true;
      const secs = Number(v);
      expiresAt = new Date(secs <= 0 ? 0 : now + secs * 1000).toISOString();
    } else if (k === "expires" && !maxAgeSet) {
      const t = Date.parse(v);
      if (!Number.isNaN(t)) expiresAt = new Date(t).toISOString();
    } else if (k === "secure") secure = true;
    else if (k === "httponly") httpOnly = true;
    else if (k === "samesite") {
      const s = v.toLowerCase();
      sameSite = s === "strict" ? "Strict" : s === "lax" ? "Lax" : s === "none" ? "None" : null;
    }
  }

  const host = url.hostname.toLowerCase();
  let hostOnly = true;
  if (domain) {
    // Reject cookies for unrelated domains (and for bare public suffix-like single labels).
    if (!(host === domain || host.endsWith(`.${domain}`))) return null;
    if (!domain.includes(".") && domain !== host) return null;
    hostOnly = false;
  } else {
    domain = host;
  }
  if (secure && url.protocol !== "https:" && url.protocol !== "wss:") return null;

  return {
    name,
    value,
    domain,
    path: path ?? defaultPath(url),
    expiresAt,
    secure,
    httpOnly,
    sameSite,
    hostOnly,
  };
}

/** Merges new cookies into a jar (same name+domain+path replaces; expired removes). */
export function mergeCookies(
  jar: CookieRecord[],
  incoming: CookieRecord[],
  now = Date.now(),
): CookieRecord[] {
  const key = (c: CookieRecord) => `${c.name}\u0000${canonicalDomain(c.domain)}\u0000${c.path}`;
  const map = new Map(jar.map((c) => [key(c), c]));
  for (const c of incoming) map.set(key(c), c);
  return [...map.values()].filter((c) => !isExpired(c, now));
}
