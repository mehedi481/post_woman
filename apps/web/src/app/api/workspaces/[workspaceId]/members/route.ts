import { NextResponse } from "next/server";
import { workspaceMemberInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { listWorkspaceMembers, setWorkspaceMember } from "@/server/organizations/workspace-members";
import { userAndWorkspace } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/workspaces/[workspaceId]/members">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  return NextResponse.json({ members: await listWorkspaceMembers(user.id, workspaceId) });
});

export const PUT = route(async (req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const { userId, role } = await parseJson(req, workspaceMemberInputSchema);
  await setWorkspaceMember(user.id, workspaceId, userId, role);
  return NextResponse.json({ members: await listWorkspaceMembers(user.id, workspaceId) });
});
