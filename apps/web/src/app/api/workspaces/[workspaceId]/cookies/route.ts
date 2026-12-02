import { NextResponse } from "next/server";
import { z } from "zod";
import { clearCookies, cookieInputSchema, listCookies, saveCookie } from "@/server/cookies/service";
import { parseJson, route } from "@/server/http";
import { userAndWorkspace } from "@/server/route-helpers";

type Ctx = RouteContext<"/api/workspaces/[workspaceId]/cookies">;

export const GET = route(async (_req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  return NextResponse.json({ cookies: await listCookies(user.id, workspaceId) });
});

export const POST = route(async (req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const input = await parseJson(
    req,
    cookieInputSchema.extend({ replaceId: z.string().max(32).optional() }),
  );
  const { replaceId, ...cookie } = input;
  await saveCookie(user.id, workspaceId, cookie, replaceId);
  return NextResponse.json({ cookies: await listCookies(user.id, workspaceId) });
});

export const DELETE = route(async (req, ctx: Ctx) => {
  const { user, workspaceId } = await userAndWorkspace(ctx.params);
  const domain = new URL(req.url).searchParams.get("domain") ?? undefined;
  await clearCookies(user.id, workspaceId, domain);
  return new NextResponse(null, { status: 204 });
});
