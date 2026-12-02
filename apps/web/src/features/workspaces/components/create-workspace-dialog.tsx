"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { createWorkspaceInputSchema } from "@post-woman/shared";
import { FormField } from "@/components/form-field";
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
import { Textarea } from "@/components/ui/textarea";
import { createWorkspace } from "../api";

type Values = z.input<typeof createWorkspaceInputSchema>;

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const form = useForm<Values>({
    resolver: zodResolver(createWorkspaceInputSchema),
    defaultValues: { name: "", description: "" },
  });
  const mutation = useMutation({
    mutationFn: createWorkspace,
    onSuccess: ({ workspace }) => {
      toast.success(`Workspace "${workspace.name}" created`);
      onOpenChange(false);
      form.reset();
      router.push(`/w/${workspace.id}`);
      router.refresh();
    },
    onError: (err) => toast.error(err.message),
  });
  const { errors } = form.formState;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New personal workspace</DialogTitle>
          <DialogDescription>Personal workspaces are private to you.</DialogDescription>
        </DialogHeader>
        <form
          id="create-workspace"
          className="grid gap-4"
          noValidate
          onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
        >
          <FormField id="ws-name" label="Name" error={errors.name?.message}>
            <Input id="ws-name" autoFocus aria-invalid={!!errors.name} {...form.register("name")} />
          </FormField>
          <FormField
            id="ws-description"
            label="Description (optional)"
            error={errors.description?.message}
          >
            <Textarea id="ws-description" rows={3} {...form.register("description")} />
          </FormField>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-workspace" disabled={mutation.isPending}>
            {mutation.isPending ? "Creating…" : "Create workspace"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
