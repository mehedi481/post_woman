import { NextResponse } from "next/server";
import { getHistoryDetail } from "@/server/history/service";
import { route } from "@/server/http";
import { userAndId } from "@/server/route-helpers";

export const GET = route(async (_req, ctx: RouteContext<"/api/history/[id]">) => {
  const { user, id } = await userAndId(ctx.params, "id", "History entry");
  return NextResponse.json({ entry: await getHistoryDetail(user.id, id) });
});
