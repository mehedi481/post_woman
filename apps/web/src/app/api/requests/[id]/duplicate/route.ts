import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { duplicateSavedRequest } from "@/server/requests/service";
import { userAndId } from "@/server/route-helpers";

export const POST = route(async (_req, ctx: RouteContext<"/api/requests/[id]/duplicate">) => {
  const { user, id } = await userAndId(ctx.params, "id", "Request");
  return NextResponse.json({ request: await duplicateSavedRequest(user.id, id) }, { status: 201 });
});
