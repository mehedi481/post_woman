import { NextResponse } from "next/server";
import { z } from "zod";
import { parseParam, route } from "@/server/http";
import { revokeInvitation } from "@/server/organizations/invitations";
import { requireUser } from "@/server/session";

export const DELETE = route(async (_req, ctx: RouteContext<"/api/invitations/[id]">) => {
  const user = await requireUser();
  const id = parseParam((await ctx.params).id, z.string().regex(/^[a-z0-9]{20,32}$/), "Invitation");
  await revokeInvitation(user.id, id);
  return new NextResponse(null, { status: 204 });
});
