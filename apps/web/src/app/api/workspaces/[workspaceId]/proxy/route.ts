import { NextResponse } from "next/server";
import { parseJson, route } from "@/server/http";
import {
  getProxySettings,
  proxySettingsInputSchema,
  updateProxySettings,
} from "@/server/proxy/service";
import { userAndWorkspace } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/workspaces/[workspaceId]/proxy">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  return NextResponse.json({ proxy: await getProxySettings(user.id, workspaceId) });
});

export const PUT = route(async (req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const input = await parseJson(req, proxySettingsInputSchema);
  return NextResponse.json({ proxy: await updateProxySettings(user.id, workspaceId, input) });
});
