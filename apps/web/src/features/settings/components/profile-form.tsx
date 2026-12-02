"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { displayNameSchema } from "@post-woman/shared";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

const schema = z.object({ name: displayNameSchema });
type Values = z.input<typeof schema>;

export function ProfileForm({ name }: { name: string }) {
  const router = useRouter();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name } });
  const { errors, isDirty, isSubmitting } = form.formState;

  async function onSubmit(values: Values) {
    const { error } = await authClient.updateUser({ name: values.name.trim() });
    if (error) {
      toast.error(error.message ?? "Could not update profile.");
      return;
    }
    toast.success("Profile updated");
    form.reset({ name: values.name.trim() });
    router.refresh();
  }

  return (
    <form className="grid max-w-lg gap-4" noValidate onSubmit={form.handleSubmit(onSubmit)}>
      <FormField id="name" label="Name" error={errors.name?.message}>
        <Input
          id="name"
          autoComplete="name"
          aria-invalid={!!errors.name}
          {...form.register("name")}
        />
      </FormField>
      <div>
        <Button type="submit" disabled={!isDirty || isSubmitting}>
          {isSubmitting ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
