import { randomBytes } from "node:crypto";
import { getPrisma } from "@post-woman/database";

// Children before parents so foreign keys are never violated.
const TABLES = [
  "test_result",
  "cookie",
  "websocket_session",
  "request_history",
  "variable_current_value",
  "environment_variable",
  "collection_variable",
  "environment",
  "request_version",
  "request",
  "folder",
  "collection",
  "activity_log",
  "workspace_member",
  "workspace",
  "invitation",
  "organization_member",
  "organization",
  "session",
  "account",
  "verification",
  "user",
];

export async function resetDatabase() {
  const db = getPrisma();
  for (const t of TABLES) await db.$executeRawUnsafe(`DELETE FROM \`${t}\``);
}

export async function createUser(name = "Test User", opts: { emailVerified?: boolean } = {}) {
  const id = randomBytes(16).toString("hex");
  return getPrisma().user.create({
    data: { id, name, email: `${id}@example.test`, emailVerified: opts.emailVerified ?? true },
  });
}

export function asCurrent(u: {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
}) {
  return { id: u.id, name: u.name, email: u.email, emailVerified: u.emailVerified, image: u.image };
}

export async function createOrganization(slug: string) {
  return getPrisma().organization.create({ data: { name: slug, slug, settings: {} } });
}
