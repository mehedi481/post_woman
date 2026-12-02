import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { serverEnv } from "@/server/env";

/** Liveness/readiness: database and execution service reachability. No secrets, no auth. */
export async function GET() {
  const checks: Record<string, "ok" | "error"> = {};
  try {
    await db().$queryRaw`SELECT 1`;
    checks.database = "ok";
  } catch {
    checks.database = "error";
  }
  try {
    const res = await fetch(new URL("/health", serverEnv().EXECUTION_URL), {
      signal: AbortSignal.timeout(2000),
    });
    checks.execution = res.ok ? "ok" : "error";
  } catch {
    checks.execution = "error";
  }
  const ok = Object.values(checks).every((v) => v === "ok");
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", checks },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
