"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

export function InvitationResponse({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const respond = async (action: "accept" | "reject") => {
    setBusy(true);
    try {
      const res = await apiFetch<
        { organizationId: string; workspaceId: string | null } | undefined
      >(`/api/invitation-tokens/${encodeURIComponent(token)}/${action}`, { method: "POST" });
      if (action === "accept" && res) {
        toast.success("You joined the organization");
        router.replace(res.workspaceId ? `/w/${res.workspaceId}` : `/orgs/${res.organizationId}`);
      } else {
        toast.success("Invitation declined");
        router.replace("/");
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  };
  return (
    <div className="flex gap-2">
      <Button disabled={busy} onClick={() => void respond("accept")}>
        Accept invitation
      </Button>
      <Button disabled={busy} variant="outline" onClick={() => void respond("reject")}>
        Decline
      </Button>
    </div>
  );
}
