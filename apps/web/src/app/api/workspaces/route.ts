import { NextResponse } from "next/server";
import { createWorkspaceInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { requireUser } from "@/server/session";
import { createPersonalWorkspace, listWorkspacesForUser } from "@/server/workspaces/service";

export const GET = route(async () => {
  const user = await requireUser();
  return NextResponse.json({ workspaces: await listWorkspacesForUser(user.id) });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const input = await parseJson(req, createWorkspaceInputSchema);
  const workspace = await createPersonalWorkspace(user.id, input);
  return NextResponse.json({ workspace }, { status: 201 });
});
