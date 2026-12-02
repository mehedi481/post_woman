import { NextResponse } from "next/server";
import { transferOwnershipInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { transferOwnership } from "@/server/organizations/service";
import { userAndOrg } from "@/server/route-org";

export const POST = route(async (req, ctx: RouteContext<"/api/organizations/[orgId]/transfer">) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  const { userId, confirmName } = await parseJson(req, transferOwnershipInputSchema);
  await transferOwnership(user.id, orgId, userId, confirmName);
  return new NextResponse(null, { status: 204 });
});
