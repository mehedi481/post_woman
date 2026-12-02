import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { listRequestVersions } from "@/server/requests/versions";
import { userAndId } from "@/server/route-helpers";

export const GET = route(async (_req, ctx: RouteContext<"/api/requests/[id]/versions">) => {
  const { user, id } = await userAndId(ctx.params, "id", "Request");
  return NextResponse.json({ versions: await listRequestVersions(user.id, id) });
});
