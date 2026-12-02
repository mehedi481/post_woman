import { NextResponse } from "next/server";
import { deleteOrganizationInputSchema, updateOrganizationInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import {
  deleteOrganization,
  getOrganizationDetail,
  updateOrganization,
} from "@/server/organizations/service";
import { userAndOrg } from "@/server/route-org";

type Ctx = RouteContext<"/api/organizations/[orgId]">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  return NextResponse.json({ organization: await getOrganizationDetail(user.id, orgId) });
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  return NextResponse.json({
    organization: await updateOrganization(
      user.id,
      orgId,
      await parseJson(req, updateOrganizationInputSchema),
    ),
  });
});

/** DELETE with a JSON body carrying the confirmation name. */
export const DELETE = route(async (req, ctx: Ctx) => {
  const { user, orgId } = await userAndOrg(ctx.params);
  const { confirmName } = await parseJson(req, deleteOrganizationInputSchema);
  await deleteOrganization(user.id, orgId, confirmName);
  return new NextResponse(null, { status: 204 });
});
