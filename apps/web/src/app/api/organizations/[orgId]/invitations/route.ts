import { NextResponse } from "next/server";
import { createInvitationInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { createInvitation, listInvitations } from "@/server/organizations/invitations";
import { userAndOrg } from "@/server/route-org";

type Ctx = RouteContext<"/api/organizations/[orgId]/invitations">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  return NextResponse.json({ invitations: await listInvitations(user.id, orgId) });
});

export const POST = route(async (req, ctx: Ctx) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  const input = await parseJson(req, createInvitationInputSchema);
  return NextResponse.json(await createInvitation(user, orgId, input), { status: 201 });
});
