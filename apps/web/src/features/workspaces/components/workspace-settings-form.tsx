"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  workspaceDescriptionSchema,
  workspaceNameSchema,
  type WorkspaceSummary,
} from "@post-woman/shared";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api-client";
import { updateWorkspace } from "../api";

const schema = z.object({ name: workspaceNameSchema, description: workspaceDescriptionSchema });
type Values = z.input<typeof schema>;

export function WorkspaceSettingsForm({
  workspace,
  canEdit,
}: {
  workspace: WorkspaceSummary;
  canEdit: boolean;
}) {
  const router = useRouter();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: workspace.name, description: workspace.description ?? "" },
  });
  const mutation = useMutation({
    mutationFn: (v: Values) =>
      updateWorkspace(workspace.id, {
        name: v.name,
        description: v.description || null,
        expectedVersion: workspace.version,
      }),
    onSuccess: ({ workspace: updated }) => {
      toast.success("Workspace saved");
      form.reset({ name: updated.name, description: updated.description ?? "" });
      router.refresh();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === "CONFLICT") {
        toast.error(err.message, {
          action: { label: "Reload", onClick: () => router.refresh() },
        });
      } else {
        toast.error(err.message);
      }
    },
  });
  const { errors, isDirty } = form.formState;

  return (
    <form
      className="grid max-w-lg gap-4"
      noValidate
      onSubmit={form.handleSubmit((v) => mutation.mutate(v))}
    >
      <FormField id="name" label="Workspace name" error={errors.name?.message}>
        <Input
          id="name"
          disabled={!canEdit}
          aria-invalid={!!errors.name}
          {...form.register("name")}
        />
      </FormField>
      <FormField id="description" label="Description" error={errors.description?.message}>
        <Textarea id="description" rows={3} disabled={!canEdit} {...form.register("description")} />
      </FormField>
      {canEdit && (
        <div>
          <Button type="submit" disabled={!isDirty || mutation.isPending}>
            {mutation.isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      )}
    </form>
  );
}
