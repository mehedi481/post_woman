import { NextResponse } from "next/server";
import { createRequestInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { createSavedRequest } from "@/server/requests/service";
import { userAndId } from "@/server/route-helpers";

export const POST = route(async (req, ctx: RouteContext<"/api/collections/[id]/requests">) => {
  const { user, id } = await userAndId(ctx.params, "id", "Collection");
  const input = await parseJson(req, createRequestInputSchema, 30 * 1024 * 1024);
  return NextResponse.json(
    { request: await createSavedRequest(user.id, id, input) },
    { status: 201 },
  );
});
