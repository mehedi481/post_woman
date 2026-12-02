import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import type { ApiErrorBody } from "@post-woman/shared";
import { serverEnv } from "@/server/env";
import { AppError } from "@/server/errors";
import { logger } from "@/server/logger";
import { clientKey, rateLimit } from "@/server/rate-limit";

const MAX_JSON_BYTES = 1024 * 1024;

export function errorResponse(err: unknown): NextResponse<ApiErrorBody> {
  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      },
      { status: err.status },
    );
  }
  logger.error("unhandled route error", {
    error:
      err instanceof Error
        ? { name: err.name, message: err.message, stack: err.stack }
        : String(err),
  });
  return NextResponse.json(
    { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defense in depth (session cookies are also SameSite=Lax): state-changing requests
 * must come from our own origin. Browsers always send Origin on cross-origin and on
 * same-origin non-GET fetches.
 */
export function assertSameOrigin(req: Request): void {
  if (SAFE_METHODS.has(req.method)) return;
  const allowed = new URL(serverEnv().BETTER_AUTH_URL).origin;
  const origin = req.headers.get("origin");
  if (origin !== allowed) {
    throw new AppError("FORBIDDEN", "Cross-origin request rejected");
  }
}

/**
 * Wraps a route handler: enforces same-origin for mutations and converts thrown errors
 * into consistent JSON error responses.
 */
export function route<C>(
  handler: (req: Request, ctx: C) => Promise<Response>,
): (req: Request, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      if (!SAFE_METHODS.has(req.method)) rateLimit(`mut:${clientKey(req)}`);
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

async function readBodyLimited(req: Request, maxBytes: number): Promise<string> {
  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > maxBytes) throw new AppError("VALIDATION_FAILED", "Request body too large");
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new AppError("VALIDATION_FAILED", "Request body too large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Parses and validates a JSON body (default limit 1 MB). */
export async function parseJson<T extends z.ZodType>(
  req: Request,
  schema: T,
  maxBytes = MAX_JSON_BYTES,
): Promise<z.infer<T>> {
  const text = await readBodyLimited(req, maxBytes);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION_FAILED", "Request body must be valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("VALIDATION_FAILED", "Invalid request", parsed.error.flatten());
  }
  return parsed.data;
}

export function parseParam<T extends z.ZodType>(
  value: unknown,
  schema: T,
  what: string,
): z.infer<T> {
  const parsed = schema.safeParse(value);
  // Malformed IDs are indistinguishable from unknown ones.
  if (!parsed.success) throw new AppError("NOT_FOUND", `${what} not found`);
  return parsed.data;
}
