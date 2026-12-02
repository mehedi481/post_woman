import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrganizationPage } from "@/features/organizations/components/organization-page";
import { getOrgAccess } from "@/server/authz/organization";
import { requireUserOrRedirect } from "@/server/session";

export const metadata: Metadata = { title: "Organization" };

export default async function OrgPage({ params }: PageProps<"/orgs/[orgId]">) {
  const { orgId } = await params;
  const user = await requireUserOrRedirect(`/orgs/${orgId}`);
  if (!/^[a-z0-9]{20,32}$/.test(orgId) || !(await getOrgAccess(user.id, orgId))) notFound();
  return (
    <main className="min-w-0 flex-1 overflow-hidden">
      <OrganizationPage orgId={orgId} currentUserId={user.id} />
    </main>
  );
}
