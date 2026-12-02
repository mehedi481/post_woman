import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { Prisma, PrismaClient } from "./generated/prisma/client";

export * from "./generated/prisma/client";

function createClient(url: string): PrismaClient {
  const adapter = new PrismaMariaDb(url);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as { __postWomanPrisma?: PrismaClient };

/** True if the cached client predates the current schema (dev: migration while running). */
function isStale(client: PrismaClient): boolean {
  const c = client as unknown as Record<string, unknown>;
  return Object.values(Prisma.ModelName).some(
    (m) => c[m.charAt(0).toLowerCase() + m.slice(1)] === undefined,
  );
}

/**
 * Process-wide Prisma client, shared across bundles and Next.js hot reloads. In
 * development it is recreated if the schema gained models since it was created.
 */
export function getPrisma(): PrismaClient {
  const cached = globalForPrisma.__postWomanPrisma;
  if (cached && process.env.NODE_ENV !== "production" && isStale(cached)) {
    void cached.$disconnect().catch(() => undefined);
    globalForPrisma.__postWomanPrisma = undefined;
  }
  if (!globalForPrisma.__postWomanPrisma) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForPrisma.__postWomanPrisma = createClient(url);
  }
  return globalForPrisma.__postWomanPrisma;
}

export { createClient as createPrismaClient };
