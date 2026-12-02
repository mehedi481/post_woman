import { NextResponse } from "next/server";
import { createFolderInputSchema } from "@post-woman/shared";
import { createFolder } from "@/server/collections/service";
import { parseJson, route } from "@/server/http";
import { userAndId } from "@/server/route-helpers";

export const POST = route(async (req, ctx: RouteContext<"/api/collections/[id]/folders">) => {
  const { user, id } = await userAndId(ctx.params, "id", "Collection");
  const input = await parseJson(req, createFolderInputSchema);
  return NextResponse.json({ folder: await createFolder(user.id, id, input) }, { status: 201 });
});
