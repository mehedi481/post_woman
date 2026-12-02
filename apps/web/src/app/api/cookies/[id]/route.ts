import { NextResponse } from "next/server";
import { deleteCookie } from "@/server/cookies/service";
import { parseParam, route } from "@/server/http";
import { requireUser } from "@/server/session";
import { z } from "zod";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/cookies/[id]">) => {
  const user = await requireUser();
  const id = parseParam((await ctx.params).id, z.string().regex(/^[a-z0-9]{20,32}$/), "Cookie");
  await deleteCookie(user.id, id);
  return new NextResponse(null, { status: 204 });
});
