"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function EmailStatus({
  email,
  verified,
  deliveryConfigured,
}: {
  email: string;
  verified: boolean;
  deliveryConfigured: boolean;
}) {
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    const { error } = await authClient.sendVerificationEmail({
      email,
      callbackURL: "/verify-email",
    });
    setSending(false);
    if (error) toast.error(error.message ?? "Could not send verification email.");
    else if (deliveryConfigured) toast.success(`Verification link sent to ${email}`);
    else toast.warning("Email delivery is not configured on this server; no email was sent.");
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-mono">{email}</span>
        {verified ? (
          <Badge variant="secondary" className="text-success">
            Verified
          </Badge>
        ) : (
          <Badge variant="outline" className="text-warning">
            Not verified
          </Badge>
        )}
      </div>
      {!verified && (
        <div>
          <Button variant="outline" size="sm" onClick={resend} disabled={sending}>
            {sending ? "Sending…" : "Send verification link"}
          </Button>
        </div>
      )}
    </div>
  );
}
