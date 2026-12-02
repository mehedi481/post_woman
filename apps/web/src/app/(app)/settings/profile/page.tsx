import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { EmailStatus } from "@/features/settings/components/email-status";
import { ProfileForm } from "@/features/settings/components/profile-form";
import { isEmailDeliveryConfigured } from "@/server/email";
import { requireUserOrRedirect } from "@/server/session";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUserOrRedirect("/settings/profile");
  return (
    <div className="flex flex-col">
      <PageHeader title="Profile" />
      <div className="grid gap-10 p-6">
        <section className="grid gap-3">
          <h2 className="text-sm font-medium">Display name</h2>
          <ProfileForm name={user.name} />
        </section>
        <section className="grid max-w-lg gap-3">
          <h2 className="text-sm font-medium">Email</h2>
          <EmailStatus
            email={user.email}
            verified={user.emailVerified}
            deliveryConfigured={isEmailDeliveryConfigured()}
          />
        </section>
      </div>
    </div>
  );
}
