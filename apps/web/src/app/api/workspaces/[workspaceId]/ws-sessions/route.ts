import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";
import { startWebSocketSession } from "@/server/websocket/service";

export const POST = route(
  async (req, ctx: RouteContext<"/api/workspaces/[workspaceId]/ws-sessions">) => {
    const { user, workspaceId } = await userAndWorkspace(ctx.params);
    const { url } = await parseJson(req, z.object({ url: z.string().min(1).max(8192) }));
    return NextResponse.json(await startWebSocketSession(user.id, workspaceId, url), {
      status: 201,
    });
  },
);
