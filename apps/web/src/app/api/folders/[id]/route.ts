import { NextResponse } from "next/server";
import { updateFolderInputSchema } from "@post-woman/shared";
import { deleteFolder, getFolderDetail, updateFolder } from "@/server/collections/service";
import { parseJson, route } from "@/server/http";
import { userAndId } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/folders/[id]">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Folder");
  return NextResponse.json({ folder: await getFolderDetail(user.id, id) });
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Folder");
  return NextResponse.json({
    folder: await updateFolder(user.id, id, await parseJson(req, updateFolderInputSchema)),
  });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Folder");
  await deleteFolder(user.id, id);
  return new NextResponse(null, { status: 204 });
});
