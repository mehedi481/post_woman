import { NextResponse } from "next/server";
import { moveInputSchema } from "@post-woman/shared";
import { moveItem } from "@/server/collections/service";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";

export const POST = route(
  async (req, ctx: RouteContext<"/api/workspaces/[workspaceId]/tree/move">) => {
    const { user, workspaceId } = await userAndWorkspace(ctx.params);
    await moveItem(user.id, workspaceId, await parseJson(req, moveInputSchema));
    return new NextResponse(null, { status: 204 });
  },
);
