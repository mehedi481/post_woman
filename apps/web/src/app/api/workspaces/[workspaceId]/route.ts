import { NextResponse } from "next/server";
import { updateWorkspaceInputSchema, workspaceIdSchema } from "@post-woman/shared";
import { notFound } from "@/server/errors";
import { parseJson, parseParam, route } from "@/server/http";
import { requireUser } from "@/server/session";
import { deleteWorkspace, getWorkspaceSummary, updateWorkspace } from "@/server/workspaces/service";

type Ctx = RouteContext<"/api/workspaces/[workspaceId]">;

export const GET = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const id = parseParam((await ctx.params).workspaceId, workspaceIdSchema, "Workspace");
  const workspace = await getWorkspaceSummary(user.id, id);
  if (!workspace) throw notFound("Workspace");
  return NextResponse.json({ workspace });
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const id = parseParam((await ctx.params).workspaceId, workspaceIdSchema, "Workspace");
  const input = await parseJson(req, updateWorkspaceInputSchema);
  const workspace = await updateWorkspace(user.id, id, input);
  return NextResponse.json({ workspace });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const user = await requireUser();
  const id = parseParam((await ctx.params).workspaceId, workspaceIdSchema, "Workspace");
  await deleteWorkspace(user.id, id);
  return new NextResponse(null, { status: 204 });
});
