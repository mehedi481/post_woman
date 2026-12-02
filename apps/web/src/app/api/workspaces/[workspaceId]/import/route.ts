import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";
import { detectImport } from "@/server/transfer/detect";
import { importNativeCollections } from "@/server/transfer/native";
import "@/server/transfer/register";

const bodySchema = z.object({ data: z.unknown() });

export const POST = route(
  async (req, ctx: RouteContext<"/api/workspaces/[workspaceId]/import">) => {
    const { user, workspaceId } = await userAndWorkspace(ctx.params);
    const { data } = await parseJson(req, bodySchema, 20 * 1024 * 1024);
    const detected = detectImport(data);
    const ids = await importNativeCollections(
      user.id,
      workspaceId,
      detected.collections,
      detected.source,
    );
    return NextResponse.json(
      { collectionIds: ids, source: detected.source, warnings: detected.warnings },
      { status: 201 },
    );
  },
);
