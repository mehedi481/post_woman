import { NextResponse } from "next/server";
import { updateRequestInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { deleteSavedRequest, getSavedRequest, updateSavedRequest } from "@/server/requests/service";
import { userAndId } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/requests/[id]">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Request");
  return NextResponse.json({ request: await getSavedRequest(user.id, id) });
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Request");
  const input = await parseJson(req, updateRequestInputSchema, 30 * 1024 * 1024);
  return NextResponse.json({ request: await updateSavedRequest(user.id, id, input) });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Request");
  await deleteSavedRequest(user.id, id);
  return new NextResponse(null, { status: 204 });
});
