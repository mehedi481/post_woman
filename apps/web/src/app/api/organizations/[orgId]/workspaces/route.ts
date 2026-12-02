import { NextResponse } from "next/server";
import { createWorkspaceInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { createOrgWorkspace } from "@/server/organizations/service";
import { userAndOrg } from "@/server/route-org";

export const POST = route(
  async (req, ctx: RouteContext<"/api/organizations/[orgId]/workspaces">) => {
    const { user, orgId } = await userAndOrg(ctx.params);
    return NextResponse.json(
      {
        workspace: await createOrgWorkspace(
          user.id,
          orgId,
          await parseJson(req, createWorkspaceInputSchema),
        ),
      },
      { status: 201 },
    );
  },
);
