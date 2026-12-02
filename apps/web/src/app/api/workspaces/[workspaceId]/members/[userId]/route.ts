import { NextResponse } from "next/server";
import { z } from "zod";
import { parseParam, route } from "@/server/http";
import { removeWorkspaceMember } from "@/server/organizations/workspace-members";
import { userAndWorkspace } from "@/server/route-helpers";

export const DELETE = route(
  async (_req, ctx: RouteContext<"/api/workspaces/[workspaceId]/members/[userId]">) => {
    const { user, workspaceId } = await userAndWorkspace(ctx.params);
    const target = parseParam((await ctx.params).userId, z.string().min(1).max(64), "Member");
    await removeWorkspaceMember(user.id, workspaceId, target);
    return new NextResponse(null, { status: 204 });
  },
);
