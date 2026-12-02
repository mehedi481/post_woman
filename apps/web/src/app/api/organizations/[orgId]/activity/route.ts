import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { listOrgActivity } from "@/server/organizations/service";
import { userAndOrg } from "@/server/route-org";

export const GET = route(async (_req, ctx: RouteContext<"/api/organizations/[orgId]/activity">) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  return NextResponse.json({ activity: await listOrgActivity(user.id, orgId) });
});
