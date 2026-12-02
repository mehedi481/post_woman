import { NextResponse } from "next/server";
import { updateEnvironmentInputSchema } from "@post-woman/shared";
import {
  deleteEnvironment,
  getEnvironmentDetail,
  updateEnvironment,
} from "@/server/environments/service";
import { parseJson, route } from "@/server/http";
import { userAndId } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/environments/[id]">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Environment");
  return NextResponse.json({ environment: await getEnvironmentDetail(user.id, id) });
});

export const PATCH = route(async (req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Environment");
  return NextResponse.json({
    environment: await updateEnvironment(
      user.id,
      id,
      await parseJson(req, updateEnvironmentInputSchema),
    ),
  });
});

export const DELETE = route(async (_req, ctx: Ctx) => {
  const { user, id } = await userAndId(ctx.params, "id", "Environment");
  await deleteEnvironment(user.id, id);
  return new NextResponse(null, { status: 204 });
});
