import { NextResponse } from "next/server";
import { restoreInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";
import { restoreBackup } from "@/server/transfer/backup";

export const POST = route(
  async (req, ctx: RouteContext<"/api/workspaces/[workspaceId]/restore">) => {
    const { user, workspaceId } = await userAndWorkspace(ctx.params);
    const input = await parseJson(req, restoreInputSchema, 50 * 1024 * 1024);
    const result = await restoreBackup(
      user.id,
      workspaceId,
      input.data,
      input.mode,
      input.confirmName,
    );
    return NextResponse.json({ result });
  },
);
