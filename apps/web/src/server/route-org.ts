import "server-only";
import { z } from "zod";
import { parseParam } from "@/server/http";
import { requireUser } from "@/server/session";

const idSchema = z.string().regex(/^[a-z0-9]{20,32}$/);

export async function userAndOrg(params: Promise<{ orgId: string }>) {
  const user = await requireUser();
  const orgId = parseParam((await params).orgId, idSchema, "Organization");
  return { user, orgId };
}
