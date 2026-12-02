"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { formatRelative } from "@/lib/format";

export interface SessionItem {
  token: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

function describeAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  const browser = /Firefox\//.test(ua)
    ? "Firefox"
    : /Edg\//.test(ua)
      ? "Edge"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Mac OS X/.test(ua)
    ? "macOS"
    : /Windows/.test(ua)
      ? "Windows"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

export function SessionsList({ sessions }: { sessions: SessionItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function revoke(token: string) {
    setBusy(token);
    const { error } = await authClient.revokeSession({ token });
    setBusy(null);
    if (error) toast.error(error.message ?? "Could not revoke session.");
    else {
      toast.success("Session revoked");
      router.refresh();
    }
  }

  async function revokeOthers() {
    setBusy("others");
    const { error } = await authClient.revokeOtherSessions();
    setBusy(null);
    if (error) toast.error(error.message ?? "Could not revoke sessions.");
    else {
      toast.success("Signed out of all other sessions");
      router.refresh();
    }
  }

  return (
    <div className="grid gap-3">
      <ul className="divide-y rounded-md border">
        {sessions.map((s) => (
          <li key={s.token} className="flex items-center justify-between gap-4 px-3 py-2">
            <div className="grid min-w-0 gap-0.5">
              <span className="flex items-center gap-2 text-sm">
                {describeAgent(s.userAgent)}
                {s.current && <Badge variant="secondary">This device</Badge>}
              </span>
              <span className="text-xs text-muted-foreground">
                {s.ipAddress ? `${s.ipAddress} · ` : ""}signed in {formatRelative(s.createdAt)}
              </span>
            </div>
            {!s.current && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() => revoke(s.token)}
              >
                Revoke
              </Button>
            )}
          </li>
        ))}
      </ul>
      {sessions.length > 1 && (
        <div>
          <Button variant="outline" size="sm" disabled={busy !== null} onClick={revokeOthers}>
            Sign out of all other sessions
          </Button>
        </div>
      )}
    </div>
  );
}
