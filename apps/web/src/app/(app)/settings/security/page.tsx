import type { Metadata } from "next";
import { headers } from "next/headers";
import { PageHeader } from "@/components/page-header";
import { ChangePasswordForm } from "@/features/settings/components/change-password-form";
import { SessionsList } from "@/features/settings/components/sessions-list";
import { auth } from "@/server/auth";
import { requireUserOrRedirect } from "@/server/session";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  await requireUserOrRedirect("/settings/security");
  const h = await headers();
  const [current, sessions] = await Promise.all([
    auth.api.getSession({ headers: h }),
    auth.api.listSessions({ headers: h }),
  ]);
  const items = sessions
    .map((s) => ({
      token: s.token,
      userAgent: s.userAgent ?? null,
      ipAddress: s.ipAddress ?? null,
      createdAt: new Date(s.createdAt).toISOString(),
      expiresAt: new Date(s.expiresAt).toISOString(),
      current: s.token === current?.session.token,
    }))
    .sort(
      (a, b) => Number(b.current) - Number(a.current) || b.createdAt.localeCompare(a.createdAt),
    );

  return (
    <div className="flex flex-col">
      <PageHeader title="Security" />
      <div className="grid gap-10 p-6">
        <section className="grid gap-3">
          <h2 className="text-sm font-medium">Change password</h2>
          <ChangePasswordForm />
        </section>
        <section className="grid max-w-2xl gap-3">
          <h2 className="text-sm font-medium">Active sessions</h2>
          <SessionsList sessions={items} />
        </section>
      </div>
    </div>
  );
}
