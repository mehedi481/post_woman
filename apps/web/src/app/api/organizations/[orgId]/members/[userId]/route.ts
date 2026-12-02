import { NextResponse } from "next/server";
import { z } from "zod";
import { updateMemberInputSchema } from "@post-woman/shared";
import { parseJson, parseParam, route } from "@/server/http";
import { removeMember, updateMemberRole } from "@/server/organizations/service";
import { userAndOrg } from "@/server/route-org";

type Ctx = RouteContext<"/api/organizations/[orgId]/members/[userId]">;
const uid = z.string().min(1).max(64);

export const PATCH = route(async (req, ctx: Ctx) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  const target = parseParam((await ctx.params).userId, uid, "Member");
  const { role } = await parseJson(req, updateMemberInputSchema);
  await updateMemberRole(user.id, orgId, target, role);
  return new NextResponse(null, { status: 204 });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  const target = parseParam((await ctx.params).userId, uid, "Member");
  await removeMember(user.id, orgId, target);
  return new NextResponse(null, { status: 204 });
});
