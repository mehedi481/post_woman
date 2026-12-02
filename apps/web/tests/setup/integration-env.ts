import { randomBytes } from "node:crypto";
import { testDatabaseUrl } from "./load-env";

// Point every server module at the test database before anything imports Prisma.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";
process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
process.env.INTERNAL_SERVICE_SECRET ??= randomBytes(32).toString("base64");
