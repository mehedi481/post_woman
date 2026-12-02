import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";
import { previewBackup } from "@/server/transfer/backup";

export const POST = route(
  async (req, ctx: RouteContext<"/api/workspaces/[workspaceId]/restore/preview">) => {
    const { user, workspaceId } = await userAndWorkspace(ctx.params);
    const { data } = await parseJson(req, z.object({ data: z.unknown() }), 50 * 1024 * 1024);
    return NextResponse.json({ preview: await previewBackup(user.id, workspaceId, data) });
  },
);
