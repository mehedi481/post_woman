import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = /^\/(w|settings|workspaces|orgs)(\/|$)/;

/** Content-Security-Policy built at request time (the WebSocket gateway URL is runtime config). */
function contentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV !== "production";
  const ws = process.env.EXECUTION_WS_PUBLIC_URL ?? "ws://localhost:4000";
  let wsOrigin = "";
  try {
    const u = new URL(ws);
    wsOrigin = `${u.protocol}//${u.host}`;
  } catch {
    /* invalid config: no extra origin */
  }
  return [
    "default-src 'self'",
    // Next.js inlines bootstrap scripts; dev mode also needs eval for fast refresh.
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${wsOrigin ? ` ${wsOrigin}` : ""}${dev ? " ws: wss:" : ""}`,
    "worker-src 'self' blob:",
    // HTML response previews render in sandboxed srcdoc iframes.
    "frame-src 'self' about:",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/**
 * Runs on every page request:
 *  - optimistic redirect to /login for protected paths without a session cookie (ADR-013);
 *    real validation happens in layouts and route handlers;
 *  - security headers that depend on runtime configuration.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PROTECTED.test(pathname) && !getSessionCookie(request, { cookiePrefix: "post_woman" })) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  const res = NextResponse.next();
  res.headers.set("Content-Security-Policy", contentSecurityPolicy());
  if (
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https"
  ) {
    res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  }
  return res;
}

export const config = {
  // Everything except static assets and the self-hosted Monaco bundle.
  matcher: ["/((?!_next/static|_next/image|monaco/|favicon.ico).*)"],
};
