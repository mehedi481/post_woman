import { NextResponse } from "next/server";
import { createEnvironmentInputSchema } from "@post-woman/shared";
import { createEnvironment, listEnvironments } from "@/server/environments/service";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/workspaces/[workspaceId]/environments">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  return NextResponse.json({ environments: await listEnvironments(user.id, workspaceId) });
});

export const POST = route(async (req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const { name } = await parseJson(req, createEnvironmentInputSchema);
  return NextResponse.json(
    { environment: await createEnvironment(user.id, workspaceId, name) },
    { status: 201 },
  );
});
