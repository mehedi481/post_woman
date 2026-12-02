import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { acceptInvitation } from "@/server/organizations/invitations";
import { requireUser } from "@/server/session";

export const POST = route(
  async (_req, ctx: RouteContext<"/api/invitation-tokens/[token]/accept">) => {
    const user = await requireUser();
    return NextResponse.json(await acceptInvitation(user, (await ctx.params).token));
  },
);
