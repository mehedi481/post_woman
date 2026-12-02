import { NextResponse } from "next/server";
import { duplicateCollection } from "@/server/collections/service";
import { route } from "@/server/http";
import { userAndId } from "@/server/route-helpers";

export const POST = route(async (_req, ctx: RouteContext<"/api/collections/[id]/duplicate">) => {
  const { user, id } = await userAndId(ctx.params, "id", "Collection");
  return NextResponse.json({ collection: await duplicateCollection(user.id, id) }, { status: 201 });
});
