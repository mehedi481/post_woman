import "server-only";
import { orgRoleCan, type OrgAction, type OrgRoleName } from "@post-woman/shared";
import { db } from "@/server/db";
import { forbidden, notFound } from "@/server/errors";

export interface OrgAccess {
  organization: { id: string; name: string; slug: string; logoUrl: string | null };
  role: OrgRoleName;
}

/** Membership lookup; deleted organizations and non-members are indistinguishable (null). */
export async function getOrgAccess(
  userId: string,
  organizationId: string,
): Promise<OrgAccess | null> {
  const m = await db().organizationMember.findFirst({
    where: { organizationId, userId, organization: { deletedAt: null } },
    select: {
      role: true,
      organization: { select: { id: true, name: true, slug: true, logoUrl: true } },
    },
  });
  return m ? { organization: m.organization, role: m.role } : null;
}

export async function requireOrgPermission(
  userId: string,
  organizationId: string,
  action: OrgAction,
): Promise<OrgAccess> {
  const access = await getOrgAccess(userId, organizationId);
  if (!access) throw notFound("Organization");
  if (!orgRoleCan(access.role, action)) throw forbidden();
  return access;
}
