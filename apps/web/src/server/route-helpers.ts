import "server-only";
import { resourceIdSchema, workspaceIdSchema } from "@post-woman/shared";
import { parseParam } from "@/server/http";
import { requireUser } from "@/server/session";

/** Common prologue: authenticated user + validated id param. */
export async function userAndId(
  params: Promise<Record<string, string | string[] | undefined>>,
  key: string,
  what: string,
) {
  const user = await requireUser();
  const id = parseParam((await params)[key], resourceIdSchema, what);
  return { user, id };
}

export async function userAndWorkspace(params: Promise<{ workspaceId: string }>) {
  const user = await requireUser();
  const workspaceId = parseParam((await params).workspaceId, workspaceIdSchema, "Workspace");
  return { user, workspaceId };
}
