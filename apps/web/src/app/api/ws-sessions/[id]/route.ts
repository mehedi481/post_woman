import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, parseParam, route } from "@/server/http";
import { requireUser } from "@/server/session";
import { finishWebSocketSession } from "@/server/websocket/service";

const schema = z.object({
  closeCode: z.number().int().nullable(),
  messagesSent: z.number().int().min(0).max(1e9),
  messagesReceived: z.number().int().min(0).max(1e9),
});

export const PATCH = route(async (req, ctx: RouteContext<"/api/ws-sessions/[id]">) => {
  const user = await requireUser();
  const id = parseParam((await ctx.params).id, z.string().regex(/^[a-z0-9]{20,32}$/), "Session");
  await finishWebSocketSession(user.id, id, await parseJson(req, schema));
  return new NextResponse(null, { status: 204 });
});
