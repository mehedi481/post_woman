import "server-only";
import { notFound } from "next/navigation";
import { workspaceIdSchema } from "@post-woman/shared";
import { requireUserOrRedirect } from "@/server/session";
import { getWorkspaceSummary } from "./service";

/** For workspace pages: resolves the user and workspace, or renders 404 on no access. */
export async function loadWorkspacePage(workspaceId: string) {
  const user = await requireUserOrRedirect(`/w/${workspaceId}`);
  if (!workspaceIdSchema.safeParse(workspaceId).success) notFound();
  const workspace = await getWorkspaceSummary(user.id, workspaceId);
  if (!workspace) notFound();
  return { user, workspace };
}
