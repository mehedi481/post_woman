import type { Metadata } from "next";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AuthCard } from "@/features/auth/components/auth-card";
import { InvitationResponse } from "@/features/organizations/components/invitation-response";
import { AppError } from "@/server/errors";
import { previewInvitation } from "@/server/organizations/invitations";
import { getCurrentUser } from "@/server/session";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitationPage({ params }: PageProps<"/invitations/[token]">) {
  const { token } = await params;
  let preview;
  try {
    preview = await previewInvitation(token);
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    return (
      <AuthCard title="Invitation not found">
        <Alert variant="destructive">
          <AlertDescription>
            This invitation link is invalid or the organization no longer exists.
          </AlertDescription>
        </Alert>
      </AuthCard>
    );
  }
  const user = await getCurrentUser();
  const next = `/invitations/${token}`;
  return (
    <AuthCard
      title={`Join ${preview.organizationName}`}
      description={`${preview.invitedBy ?? "Someone"} invited ${preview.email} as ${preview.role.toLowerCase()}.`}
    >
      {preview.status !== "PENDING" ? (
        <Alert variant="destructive">
          <AlertDescription>This invitation is {preview.status.toLowerCase()}.</AlertDescription>
        </Alert>
      ) : !user ? (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">
            Sign in or create an account with {preview.email} to respond.
          </p>
          <Button asChild>
            <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/register">Create account</Link>
          </Button>
        </div>
      ) : user.email.toLowerCase() !== preview.email ? (
        <Alert variant="destructive">
          <AlertDescription>
            You are signed in as {user.email}, but this invitation was sent to {preview.email}. Sign
            out and sign in with that account.
          </AlertDescription>
        </Alert>
      ) : !user.emailVerified ? (
        <Alert variant="destructive">
          <AlertDescription>
            Verify your email address first (see Profile settings), then open this link again.
          </AlertDescription>
        </Alert>
      ) : (
        <InvitationResponse token={token} />
      )}
    </AuthCard>
  );
}
