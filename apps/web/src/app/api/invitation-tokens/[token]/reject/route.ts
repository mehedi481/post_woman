import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { rejectInvitation } from "@/server/organizations/invitations";
import { requireUser } from "@/server/session";

export const POST = route(
  async (_req, ctx: RouteContext<"/api/invitation-tokens/[token]/reject">) => {
    const user = await requireUser();
    await rejectInvitation(user, (await ctx.params).token);
    return new NextResponse(null, { status: 204 });
  },
);
