import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { userAndId } from "@/server/route-helpers";
import { nativeToPostman } from "@post-woman/shared";
import { exportCollection } from "@/server/transfer/native";

export const GET = route(async (req, ctx: RouteContext<"/api/collections/[id]/export">) => {
  const { user, id } = await userAndId(ctx.params, "id", "Collection");
  const params = new URL(req.url).searchParams;
  const includeSecrets = params.get("secrets") === "1";
  const postman = params.get("format") === "postman";
  const data = await exportCollection(user.id, id, includeSecrets);
  const base = data.collection.name.replace(/[^\w.-]+/g, "_").slice(0, 80) || "collection";
  const filename = postman ? `${base}.postman_collection.json` : `${base}.post_woman.json`;
  const body = postman ? nativeToPostman(data.collection) : data;
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
});
