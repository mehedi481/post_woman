import "server-only";
import { AppError } from "@/server/errors";

/**
 * Fixed-window in-memory limiter for application API mutations (per client key).
 * Per-process: behind several web instances use a shared store (documented limitation).
 */
const WINDOW_MS = 60_000;
const LIMIT = Number(process.env.API_RATE_LIMIT_PER_MINUTE ?? 600);
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit = LIMIT) {
  const now = Date.now();
  if (hits.size > 50_000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  entry.count++;
  if (entry.count > limit)
    throw new AppError("RATE_LIMITED", "Too many requests. Slow down and try again in a minute.");
}

export function clientKey(req: Request): string {
  // Behind a trusted reverse proxy the first X-Forwarded-For entry is the client.
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "local";
}
