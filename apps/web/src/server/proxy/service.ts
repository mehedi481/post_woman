import "server-only";
import { z } from "zod";
import type { Prisma } from "@post-woman/database";
import { REDACTED, type ProxyConfig } from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { aad, decrypt, encrypt } from "@/server/crypto";
import { db } from "@/server/db";

/** Workspace-level outbound proxy. The password is encrypted and never returned to clients. */

export const proxySettingsInputSchema = z.object({
  enabled: z.boolean(),
  url: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (u) => u === "" || /^https?:\/\/[^\s/]+/i.test(u),
      "Proxy URL must start with http:// or https://",
    ),
  username: z.string().max(1024).default(""),
  /** null or REDACTED keeps the stored password; "" clears it. */
  password: z.string().max(1024).nullable(),
});

const storedSchema = z.object({
  enabled: z.boolean().default(false),
  url: z.string().default(""),
  username: z.string().default(""),
  passwordEnc: z.string().nullable().default(null),
});

export interface ProxySettingsView {
  enabled: boolean;
  url: string;
  username: string;
  hasPassword: boolean;
}

function readStored(settings: unknown) {
  const s =
    (settings && typeof settings === "object"
      ? (settings as Record<string, unknown>).proxy
      : undefined) ?? {};
  return storedSchema.parse(s);
}

export async function getProxySettings(
  userId: string,
  workspaceId: string,
): Promise<ProxySettingsView> {
  const access = await requireWorkspacePermission(userId, workspaceId, "workspace:read");
  const ws = await db().workspace.findUniqueOrThrow({
    where: { id: access.workspace.id },
    select: { settings: true },
  });
  const p = readStored(ws.settings);
  return {
    enabled: p.enabled,
    url: p.url,
    username: p.username,
    hasPassword: p.passwordEnc !== null,
  };
}

export async function updateProxySettings(
  userId: string,
  workspaceId: string,
  input: z.infer<typeof proxySettingsInputSchema>,
) {
  await requireWorkspacePermission(userId, workspaceId, "workspace:update");
  await db().$transaction(async (tx) => {
    const ws = await tx.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { settings: true },
    });
    const settings = (ws.settings && typeof ws.settings === "object" ? ws.settings : {}) as Record<
      string,
      unknown
    >;
    const prev = readStored(settings);
    const keep = input.password === null || input.password === REDACTED;
    const passwordEnc = keep
      ? prev.passwordEnc
      : input.password === ""
        ? null
        : encrypt(input.password!, aad.proxy(workspaceId));
    const proxy = {
      enabled: input.enabled && input.url !== "",
      url: input.url,
      username: input.username,
      passwordEnc,
    };
    await tx.workspace.update({
      where: { id: workspaceId },
      data: { settings: { ...settings, proxy } as Prisma.InputJsonObject },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "workspace.proxy_updated",
      targetType: "workspace",
      targetId: workspaceId,
      workspaceId,
      metadata: { enabled: proxy.enabled },
    });
  });
  return getProxySettings(userId, workspaceId);
}

/** Proxy configuration for the executor, or null when disabled. */
export async function loadProxyForExecution(workspaceId: string): Promise<ProxyConfig | null> {
  const ws = await db().workspace.findUnique({
    where: { id: workspaceId },
    select: { settings: true },
  });
  const p = readStored(ws?.settings);
  if (!p.enabled || !p.url) return null;
  return {
    url: p.url,
    ...(p.username ? { username: p.username } : {}),
    ...(p.passwordEnc ? { password: decrypt(p.passwordEnc, aad.proxy(workspaceId)) } : {}),
  };
}
