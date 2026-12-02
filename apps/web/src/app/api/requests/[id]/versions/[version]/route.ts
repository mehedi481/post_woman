import { NextResponse } from "next/server";
import { z } from "zod";
import { parseParam, route } from "@/server/http";
import { getRequestVersion } from "@/server/requests/versions";
import { userAndId } from "@/server/route-helpers";

export const GET = route(
  async (_req, ctx: RouteContext<"/api/requests/[id]/versions/[version]">) => {
    const { user, id } = await userAndId(ctx.params, "id", "Request");
    const version = parseParam(
      Number((await ctx.params).version),
      z.number().int().positive(),
      "Version",
    );
    return NextResponse.json({ version: await getRequestVersion(user.id, id, version) });
  },
);
