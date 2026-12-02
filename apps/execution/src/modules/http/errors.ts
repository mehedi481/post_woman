import type { ExecutionErrorCode } from "@post-woman/shared";

const TLS_CODES = new Set([
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_NOT_YET_VALID",
  "ERR_SSL_WRONG_VERSION_NUMBER",
  "EPROTO",
]);

function* chain(err: unknown): Generator<Record<string, unknown>> {
  let cur: unknown = err;
  for (let i = 0; i < 8 && cur && typeof cur === "object"; i++) {
    yield cur as Record<string, unknown>;
    const agg = (cur as { errors?: unknown[] }).errors;
    if (Array.isArray(agg) && agg.length) {
      for (const e of agg) if (e && typeof e === "object") yield e as Record<string, unknown>;
    }
    cur = (cur as { cause?: unknown }).cause;
  }
}

/** Maps network/library errors to a stable code and a message safe to show users. */
export function classifyError(
  err: unknown,
  ctx: { timedOut: boolean; cancelled: boolean },
): {
  code: ExecutionErrorCode;
  message: string;
} {
  if (ctx.cancelled) return { code: "CANCELLED", message: "Request was cancelled" };
  if (ctx.timedOut) return { code: "TIMEOUT", message: "Request timed out" };
  for (const e of chain(err)) {
    const code = typeof e.code === "string" ? e.code : "";
    const message = typeof e.message === "string" ? e.message : "";
    if (code === "BLOCKED_DESTINATION") return { code: "BLOCKED_DESTINATION", message };
    if (code === "DNS_FAILURE" || code === "ENOTFOUND" || code === "EAI_AGAIN") {
      return { code: "DNS_FAILURE", message: message || "Could not resolve host" };
    }
    if (TLS_CODES.has(code) || /certificate|SSL|TLS/i.test(message)) {
      return {
        code: "TLS_ERROR",
        message: `TLS error: ${message || code}. If this is a test server with a self-signed certificate, you can disable SSL verification for this request.`,
      };
    }
    if (
      code === "UND_ERR_CONNECT_TIMEOUT" ||
      code === "UND_ERR_HEADERS_TIMEOUT" ||
      code === "UND_ERR_BODY_TIMEOUT"
    ) {
      return { code: "TIMEOUT", message: "Request timed out" };
    }
    if (
      [
        "ECONNREFUSED",
        "ECONNRESET",
        "EHOSTUNREACH",
        "ENETUNREACH",
        "EPIPE",
        "UND_ERR_SOCKET",
        "UND_ERR_CLOSED",
      ].includes(code)
    ) {
      return { code: "CONNECTION_FAILED", message: `Connection failed (${code})` };
    }
  }
  return {
    code: "CONNECTION_FAILED",
    message: err instanceof Error ? err.message : "Request failed",
  };
}
