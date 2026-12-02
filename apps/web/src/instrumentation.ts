/**
 * Next.js instrumentation: validates configuration at boot (fail fast) and logs unhandled
 * request errors in a structured, payload-free form. Plug an error tracker in here.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { serverEnv } = await import("@/server/env");
    serverEnv();
  }
}

export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routerKind: string; routeType: string },
) {
  const err = error as { message?: string; digest?: string; name?: string };
  console.error(
    JSON.stringify({
      level: "error",
      time: new Date().toISOString(),
      msg: "request error",
      // Path only (no query string): queries can carry tokens.
      path: request.path.split("?")[0],
      method: request.method,
      routeType: context.routeType,
      error: { name: err?.name, message: err?.message, digest: err?.digest },
    }),
  );
}
