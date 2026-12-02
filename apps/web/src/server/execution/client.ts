import "server-only";
import type { ExecuteHttpRequest, ExecutionResult } from "@post-woman/shared";
import { signInternalToken } from "@post-woman/shared/server";
import { serverEnv } from "@/server/env";
import { logger } from "@/server/logger";

function failure(code: "INTERNAL" | "CANCELLED", message: string): ExecutionResult {
  return {
    ok: false,
    error: { code, message },
    timings: { ttfbMs: null, totalMs: 0 },
    redirects: [],
  };
}

/**
 * Sends a resolved request to the execution service on behalf of a user. The signal is
 * forwarded so that a browser cancellation aborts the outbound request end to end.
 */
export async function executeViaService(
  caller: { userId: string; workspaceId: string },
  request: ExecuteHttpRequest,
  signal: AbortSignal,
): Promise<ExecutionResult> {
  const env = serverEnv();
  const token = signInternalToken(env.INTERNAL_SERVICE_SECRET, {
    sub: caller.userId,
    wid: caller.workspaceId,
    aud: "http",
  });
  let res: Response;
  try {
    res = await fetch(new URL("/v1/http/execute", env.EXECUTION_URL), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    if (signal.aborted) return failure("CANCELLED", "Request was cancelled");
    logger.error("execution service unreachable", {
      error: err instanceof Error ? err.message : String(err),
    });
    return failure("INTERNAL", "The execution service is unavailable. Check that it is running.");
  }
  if (!res.ok) {
    logger.error("execution service error", { status: res.status });
    return failure("INTERNAL", `The execution service returned HTTP ${res.status}.`);
  }
  return (await res.json()) as ExecutionResult;
}
