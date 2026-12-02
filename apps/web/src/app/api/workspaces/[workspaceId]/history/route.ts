import { NextResponse } from "next/server";
import { clearHistory, listHistory } from "@/server/history/service";
import { route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/workspaces/[workspaceId]/history">;

export const GET = route(async (req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const limit = Number(new URL(req.url).searchParams.get("limit") ?? "100") || 100;
  return NextResponse.json({ history: await listHistory(user.id, workspaceId, limit) });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  await clearHistory(user.id, workspaceId);
  return new NextResponse(null, { status: 204 });
});
