import { NextResponse } from "next/server";
import { z } from "zod";
import { requestDraftSchema, workspaceIdSchema } from "@post-woman/shared";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { runExecution } from "@/server/execution/run";
import { parseJson, parseParam, route } from "@/server/http";
import { requireUser } from "@/server/session";

const bodySchema = z.object({
  draft: requestDraftSchema,
  /** Saved request this draft belongs to (enables collection/folder auth & variables). */
  requestId: z.string().max(32).nullable().optional(),
  environmentId: z.string().max(32).nullable().optional(),
  name: z.string().max(200).optional(),
});

// Up to 30 MB to accommodate multipart file uploads (base64-encoded).
const MAX_EXECUTE_BYTES = 30 * 1024 * 1024;

type Ctx = RouteContext<"/api/workspaces/[workspaceId]/execute">;

export const POST = route(async (req, ctx: Ctx) => {
  const user = await requireUser();
  const workspaceId = parseParam((await ctx.params).workspaceId, workspaceIdSchema, "Workspace");
  const access = await requireWorkspacePermission(user.id, workspaceId, "request:execute");
  const input = await parseJson(req, bodySchema, MAX_EXECUTE_BYTES);
  const result = await runExecution({
    userId: user.id,
    access,
    draft: input.draft,
    requestId: input.requestId ?? null,
    environmentId: input.environmentId ?? null,
    name: input.name,
    signal: req.signal,
  });
  return NextResponse.json(result);
});
