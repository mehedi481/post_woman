import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, parseParam, route } from "@/server/http";
import { restoreRequestVersion } from "@/server/requests/versions";
import { userAndId } from "@/server/route-helpers";

export const POST = route(
  async (req, ctx: RouteContext<"/api/requests/[id]/versions/[version]/restore">) => {
    const { user, id } = await userAndId(ctx.params, "id", "Request");
    const version = parseParam(
      Number((await ctx.params).version),
      z.number().int().positive(),
      "Version",
    );
    const { expectedVersion } = await parseJson(
      req,
      z.object({ expectedVersion: z.number().int().positive() }),
    );
    return NextResponse.json({
      request: await restoreRequestVersion(user.id, id, version, expectedVersion),
    });
  },
);
