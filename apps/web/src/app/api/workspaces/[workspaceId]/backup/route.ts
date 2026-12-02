import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";
import { createBackup } from "@/server/transfer/backup";

export const GET = route(async (req, ctx: RouteContext<"/api/workspaces/[workspaceId]/backup">) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const includeSecrets = new URL(req.url).searchParams.get("secrets") === "1";
  const backup = await createBackup(user.id, workspaceId, includeSecrets);
  const date = backup.exportedAt.slice(0, 10);
  const name = backup.workspace.name.replace(/[^\w.-]+/g, "_").slice(0, 60) || "workspace";
  return new NextResponse(JSON.stringify(backup, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${name}-${date}.post_woman-backup.json"`,
      "cache-control": "no-store",
    },
  });
});
