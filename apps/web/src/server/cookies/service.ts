import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { CookieRecord } from "@post-woman/shared";
import { requireWorkspacePermission } from "@/server/authz/workspace";
import { aad, decrypt, encrypt } from "@/server/crypto";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";

/**
 * Server-side cookie jar. Cookies belong to one user in one workspace: they often carry
 * that person's session, so they are never shared with teammates or other workspaces.
 */

export const cookieInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^[^\s;=,]+$/, "Invalid cookie name"),
  value: z
    .string()
    .max(8192)
    .regex(/^[^;\r\n]*$/, "Cookie values cannot contain ';' or line breaks"),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(253)
    .regex(/^\.?[a-z0-9.-]+$/, "Invalid domain"),
  path: z.string().max(1024).startsWith("/").default("/"),
  expiresAt: z.string().datetime().nullable().default(null),
  secure: z.boolean().default(false),
  httpOnly: z.boolean().default(false),
  sameSite: z.enum(["Strict", "Lax", "None"]).nullable().default(null),
  hostOnly: z.boolean().default(true),
});
export type CookieInput = z.infer<typeof cookieInputSchema>;

export interface CookieView extends CookieRecord {
  id: string;
}

function cookieKey(c: { domain: string; path: string; name: string }) {
  return createHash("sha256")
    .update(`${c.domain.replace(/^\./, "").toLowerCase()}\u0000${c.path}\u0000${c.name}`)
    .digest("hex");
}

type Row = Awaited<ReturnType<ReturnType<typeof db>["cookie"]["findMany"]>>[number];

function toView(r: Row, userId: string, workspaceId: string): CookieView {
  return {
    id: r.id,
    name: r.name,
    value: decrypt(r.valueEnc, aad.cookie(userId, workspaceId)),
    domain: r.domain,
    path: r.path,
    expiresAt: r.expiresAt?.toISOString() ?? null,
    secure: r.secure,
    httpOnly: r.httpOnly,
    sameSite: (r.sameSite as CookieRecord["sameSite"]) ?? null,
    hostOnly: r.hostOnly,
  };
}

/** Unexpired cookies for the executor (expired rows are purged opportunistically). */
export async function loadJar(userId: string, workspaceId: string): Promise<CookieRecord[]> {
  const now = new Date();
  await db().cookie.deleteMany({ where: { workspaceId, userId, expiresAt: { lte: now } } });
  const rows = await db().cookie.findMany({ where: { workspaceId, userId }, take: 2000 });
  return rows.map((r) => {
    const { id: _id, ...c } = toView(r, userId, workspaceId);
    void _id;
    return c;
  });
}

async function upsert(userId: string, workspaceId: string, c: CookieRecord) {
  const key = cookieKey(c);
  if (c.expiresAt && new Date(c.expiresAt).getTime() <= Date.now()) {
    await db().cookie.deleteMany({ where: { workspaceId, userId, cookieKey: key } });
    return;
  }
  const data = {
    name: c.name,
    domain: c.domain,
    path: c.path,
    valueEnc: encrypt(c.value, aad.cookie(userId, workspaceId)),
    expiresAt: c.expiresAt ? new Date(c.expiresAt) : null,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: c.sameSite,
    hostOnly: c.hostOnly,
  };
  await db().cookie.upsert({
    where: { workspaceId_userId_cookieKey: { workspaceId, userId, cookieKey: key } },
    update: data,
    create: { workspaceId, userId, cookieKey: key, ...data },
  });
}

/** Stores cookies set by responses. */
export async function persistSetCookies(
  userId: string,
  workspaceId: string,
  cookies: CookieRecord[],
) {
  for (const c of cookies) await upsert(userId, workspaceId, c);
}

export async function listCookies(userId: string, workspaceId: string): Promise<CookieView[]> {
  await requireWorkspacePermission(userId, workspaceId, "request:execute");
  const rows = await db().cookie.findMany({
    where: { workspaceId, userId },
    orderBy: [{ domain: "asc" }, { name: "asc" }],
  });
  return rows.map((r) => toView(r, userId, workspaceId));
}

export async function saveCookie(
  userId: string,
  workspaceId: string,
  input: CookieInput,
  replaceId?: string,
) {
  await requireWorkspacePermission(userId, workspaceId, "request:execute");
  if (replaceId) await deleteCookie(userId, replaceId);
  await upsert(userId, workspaceId, {
    ...input,
    domain: input.domain.replace(/^\./, ""),
    hostOnly: input.domain.startsWith(".") ? false : input.hostOnly,
  });
}

export async function deleteCookie(userId: string, id: string) {
  const row = await db().cookie.findFirst({ where: { id, userId } });
  if (!row) throw notFound("Cookie");
  await requireWorkspacePermission(userId, row.workspaceId, "request:execute");
  await db().cookie.delete({ where: { id } });
}

export async function clearCookies(userId: string, workspaceId: string, domain?: string) {
  await requireWorkspacePermission(userId, workspaceId, "request:execute");
  await db().cookie.deleteMany({ where: { workspaceId, userId, ...(domain ? { domain } : {}) } });
}
