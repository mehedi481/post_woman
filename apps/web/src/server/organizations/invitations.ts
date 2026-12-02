import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@post-woman/database";
import { ORG_ROLE_RANK, type InvitationPreview, type InvitationView } from "@post-woman/shared";
import { recordActivity } from "@/server/activity";
import { requireOrgPermission } from "@/server/authz/organization";
import { db } from "@/server/db";
import { emailProvider, type DeliveryStatus } from "@/server/email";
import { invitationEmail } from "@/server/email/templates";
import { serverEnv } from "@/server/env";
import { AppError, notFound } from "@/server/errors";
import type { CurrentUser } from "@/server/session";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Marks pending invitations past their expiry as EXPIRED (frees the one-active slot). */
async function expireStale(where: Prisma.InvitationWhereInput = {}) {
  await db().invitation.updateMany({
    where: { ...where, status: "PENDING", expiresAt: { lte: new Date() } },
    data: { status: "EXPIRED", pendingKey: null },
  });
}

function toView(i: {
  id: string;
  email: string;
  role: InvitationView["role"];
  status: InvitationView["status"];
  expiresAt: Date;
  createdAt: Date;
  invitedBy: { name: string } | null;
}): InvitationView {
  return {
    id: i.id,
    email: i.email,
    role: i.role,
    status: i.status,
    invitedBy: i.invitedBy?.name ?? null,
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  };
}

export async function createInvitation(
  actor: CurrentUser,
  organizationId: string,
  input: { email: string; role: "ADMIN" | "EDITOR" | "VIEWER"; workspaceIds: string[] },
): Promise<{ invitation: InvitationView; delivery: DeliveryStatus; link: string | null }> {
  const access = await requireOrgPermission(actor.id, organizationId, "org:manage_members");
  if (access.role !== "OWNER" && ORG_ROLE_RANK[input.role] >= ORG_ROLE_RANK[access.role]) {
    throw new AppError("FORBIDDEN", "You can only invite members with a role lower than yours");
  }
  const email = input.email.trim().toLowerCase();
  const existing = await db().organizationMember.findFirst({
    where: { organizationId, user: { email } },
  });
  if (existing)
    throw new AppError("CONFLICT", "That person is already a member of this organization");
  const workspaceIds = [...new Set(input.workspaceIds)];
  if (workspaceIds.length) {
    const count = await db().workspace.count({
      where: { id: { in: workspaceIds }, organizationId, deletedAt: null },
    });
    if (count !== workspaceIds.length)
      throw new AppError("VALIDATION_FAILED", "Some workspaces do not belong to this organization");
  }
  await expireStale({ organizationId, email });

  const token = randomBytes(32).toString("base64url");
  let created;
  try {
    created = await db().$transaction(async (tx) => {
      const inv = await tx.invitation.create({
        data: {
          organizationId,
          email,
          role: input.role,
          workspaceIds,
          tokenHash: hashToken(token),
          pendingKey: `${organizationId}:${email}`,
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
          invitedById: actor.id,
        },
        include: { invitedBy: { select: { name: true } } },
      });
      await recordActivity(tx, {
        actorUserId: actor.id,
        action: "invitation.created",
        targetType: "invitation",
        targetId: inv.id,
        organizationId,
        metadata: { email, role: input.role },
      });
      return inv;
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(
        "CONFLICT",
        "An invitation for this email is already pending. Revoke it to send a new one.",
      );
    }
    throw err;
  }

  const link = `${serverEnv().BETTER_AUTH_URL.replace(/\/$/, "")}/invitations/${token}`;
  const delivery = await emailProvider().send(
    invitationEmail(email, actor.name, access.organization.name, input.role, link),
  );
  // Without email delivery the inviter needs the link to share it themselves.
  return { invitation: toView(created), delivery, link: delivery === "sent" ? null : link };
}

export async function listInvitations(
  userId: string,
  organizationId: string,
): Promise<InvitationView[]> {
  await requireOrgPermission(userId, organizationId, "org:manage_members");
  await expireStale({ organizationId });
  const rows = await db().invitation.findMany({
    where: { organizationId, status: "PENDING" },
    include: { invitedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(toView);
}

export async function revokeInvitation(userId: string, invitationId: string) {
  const inv = await db().invitation.findUnique({ where: { id: invitationId } });
  if (!inv) throw notFound("Invitation");
  await requireOrgPermission(userId, inv.organizationId, "org:manage_members");
  if (inv.status !== "PENDING")
    throw new AppError("CONFLICT", "Only pending invitations can be revoked");
  await db().$transaction(async (tx) => {
    await tx.invitation.update({
      where: { id: inv.id },
      data: { status: "REVOKED", pendingKey: null, respondedAt: new Date() },
    });
    await recordActivity(tx, {
      actorUserId: userId,
      action: "invitation.revoked",
      targetType: "invitation",
      targetId: inv.id,
      organizationId: inv.organizationId,
      metadata: { email: inv.email },
    });
  });
}

async function findByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) throw notFound("Invitation");
  const inv = await db().invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      organization: { select: { name: true, deletedAt: true } },
      invitedBy: { select: { name: true } },
    },
  });
  if (!inv || inv.organization.deletedAt) throw notFound("Invitation");
  if (inv.status === "PENDING" && inv.expiresAt <= new Date()) {
    await db().invitation.update({
      where: { id: inv.id },
      data: { status: "EXPIRED", pendingKey: null },
    });
    inv.status = "EXPIRED";
  }
  return inv;
}

export async function previewInvitation(token: string): Promise<InvitationPreview> {
  const inv = await findByToken(token);
  return {
    organizationName: inv.organization.name,
    role: inv.role,
    email: inv.email,
    invitedBy: inv.invitedBy?.name ?? null,
    expiresAt: inv.expiresAt.toISOString(),
    status: inv.status,
  };
}

/**
 * The signed-in user's verified email must match the invited address, so a leaked link
 * (or an unverified account using someone else's address) cannot join the organization.
 */
function assertInvitee(user: CurrentUser, email: string) {
  if (user.email.toLowerCase() !== email)
    throw new AppError(
      "FORBIDDEN",
      `This invitation was sent to ${email}. Sign in with that account to respond.`,
    );
  if (!user.emailVerified)
    throw new AppError("FORBIDDEN", "Verify your email address before accepting invitations.");
}

export async function acceptInvitation(user: CurrentUser, token: string) {
  const inv = await findByToken(token);
  if (inv.status !== "PENDING")
    throw new AppError("CONFLICT", `This invitation is ${inv.status.toLowerCase()}.`);
  assertInvitee(user, inv.email);
  return db().$transaction(async (tx) => {
    // Claim the invitation atomically (prevents double acceptance).
    const claimed = await tx.invitation.updateMany({
      where: { id: inv.id, status: "PENDING" },
      data: {
        status: "ACCEPTED",
        pendingKey: null,
        acceptedById: user.id,
        respondedAt: new Date(),
      },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", "This invitation was already used.");
    const already = await tx.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: inv.organizationId, userId: user.id } },
    });
    if (!already)
      await tx.organizationMember.create({
        data: { organizationId: inv.organizationId, userId: user.id, role: inv.role },
      });
    const ids = Array.isArray(inv.workspaceIds) ? (inv.workspaceIds as string[]) : [];
    if (ids.length && (inv.role === "EDITOR" || inv.role === "VIEWER")) {
      const valid = await tx.workspace.findMany({
        where: { id: { in: ids }, organizationId: inv.organizationId, deletedAt: null },
        select: { id: true },
      });
      for (const w of valid) {
        await tx.workspaceMember.upsert({
          where: { workspaceId_userId: { workspaceId: w.id, userId: user.id } },
          update: {},
          create: { workspaceId: w.id, userId: user.id, role: inv.role },
        });
      }
    }
    await recordActivity(tx, {
      actorUserId: user.id,
      action: "invitation.accepted",
      targetType: "invitation",
      targetId: inv.id,
      organizationId: inv.organizationId,
      metadata: { role: inv.role },
    });
    const first = await tx.workspace.findFirst({
      where: {
        organizationId: inv.organizationId,
        deletedAt: null,
        ...(inv.role === "OWNER" || inv.role === "ADMIN"
          ? {}
          : { members: { some: { userId: user.id } } }),
      },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    return { organizationId: inv.organizationId, workspaceId: first?.id ?? null };
  });
}

export async function rejectInvitation(user: CurrentUser, token: string) {
  const inv = await findByToken(token);
  if (inv.status !== "PENDING")
    throw new AppError("CONFLICT", `This invitation is ${inv.status.toLowerCase()}.`);
  assertInvitee(user, inv.email);
  await db().$transaction(async (tx) => {
    await tx.invitation.update({
      where: { id: inv.id },
      data: { status: "REJECTED", pendingKey: null, respondedAt: new Date() },
    });
    await recordActivity(tx, {
      actorUserId: user.id,
      action: "invitation.rejected",
      targetType: "invitation",
      targetId: inv.id,
      organizationId: inv.organizationId,
      metadata: {},
    });
  });
}
