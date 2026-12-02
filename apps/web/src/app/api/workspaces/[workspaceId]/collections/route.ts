import { NextResponse } from "next/server";
import { createCollectionInputSchema } from "@post-woman/shared";
import { createCollection, getWorkspaceTree } from "@/server/collections/service";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/workspaces/[workspaceId]/collections">;

/** Returns the full collection tree (collections, folders, request summaries). */
export const GET = route(async (_req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  return NextResponse.json(await getWorkspaceTree(user.id, workspaceId));
});

export const POST = route(async (req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const input = await parseJson(req, createCollectionInputSchema);
  return NextResponse.json(
    { collection: await createCollection(user.id, workspaceId, input) },
    { status: 201 },
  );
});
