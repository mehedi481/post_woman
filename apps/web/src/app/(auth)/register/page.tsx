import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/components/auth-card";
import { RegisterForm } from "@/features/auth/components/register-form";
import { isEmailDeliveryConfigured } from "@/server/email";
import { serverEnv } from "@/server/env";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <AuthCard
      title="Create your account"
      description="You get a private personal workspace right away."
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <RegisterForm
        requireVerification={serverEnv().AUTH_REQUIRE_EMAIL_VERIFICATION}
        emailDeliveryConfigured={isEmailDeliveryConfigured()}
      />
    </AuthCard>
  );
}
