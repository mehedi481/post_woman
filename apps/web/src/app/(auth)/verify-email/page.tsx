import type { Metadata } from "next";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AuthCard } from "@/features/auth/components/auth-card";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Verify email" };

/** Landing page after Better Auth processes a verification link. */
export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { error } = await searchParams;
  const user = await getCurrentUser();
  if (error || !user?.emailVerified) {
    return (
      <AuthCard title="Verification failed">
        <Alert variant="destructive">
          <AlertDescription>
            This verification link is invalid or has expired. Sign in to request a new one.
          </AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <Link href="/login">Go to sign in</Link>
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Email verified" description={`${user.email} is confirmed.`}>
      <Button asChild>
        <Link href="/">Continue to POST_WOMAN</Link>
      </Button>
    </AuthCard>
  );
}
