import { NextResponse } from "next/server";
import { updateCollectionInputSchema } from "@post-woman/shared";
import {
  deleteCollection,
  getCollectionDetail,
  updateCollection,
} from "@/server/collections/service";
import { parseJson, route } from "@/server/http";
import { userAndId } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/collections/[id]">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Collection");
  return NextResponse.json({ collection: await getCollectionDetail(user.id, id) });
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Collection");
  const input = await parseJson(req, updateCollectionInputSchema);
  return NextResponse.json({ collection: await updateCollection(user.id, id, input) });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Collection");
  await deleteCollection(user.id, id);
  return new NextResponse(null, { status: 204 });
});
