import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, route } from "@/server/http";
import { currentVersions } from "@/server/requests/versions";
import { userAndWorkspace } from "@/server/route-helpers";

export const POST = route(
  async (req, ctx: RouteContext<"/api/workspaces/[workspaceId]/request-versions">) => {
    const { user, workspaceId } = await userAndWorkspace(ctx.params);
    const { ids } = await parseJson(
      req,
      z.object({ ids: z.array(z.string().regex(/^[a-z0-9]{20,32}$/)).max(100) }),
    );
    return NextResponse.json({ versions: await currentVersions(user.id, workspaceId, ids) });
  },
);
