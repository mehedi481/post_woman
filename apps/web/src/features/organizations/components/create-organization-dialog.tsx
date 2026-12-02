"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { orgApi } from "../api";

export function CreateOrganizationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New organization</DialogTitle>
          <DialogDescription>
            Organizations hold shared workspaces for your team. You become the owner.
          </DialogDescription>
        </DialogHeader>
        <form
          id="create-org"
          className="grid gap-1.5"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const org = await orgApi.create(name.trim());
              toast.success("Organization created");
              onOpenChange(false);
              setName("");
              router.push(`/orgs/${org.id}`);
              router.refresh();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Could not create organization");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Label htmlFor="org-new-name">Name</Label>
          <Input
            id="org-new-name"
            autoFocus
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-org" disabled={busy || !name.trim()}>
            Create organization
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
