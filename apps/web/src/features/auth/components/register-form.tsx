"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { PASSWORD_MIN_LENGTH, registerInputSchema } from "@post-woman/shared";
import { FormField } from "@/components/form-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

type Values = z.input<typeof registerInputSchema>;

export function RegisterForm({
  requireVerification,
  emailDeliveryConfigured,
}: {
  requireVerification: boolean;
  emailDeliveryConfigured: boolean;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(registerInputSchema) });

  async function onSubmit(values: Values) {
    setFormError(null);
    const { error } = await authClient.signUp.email({
      name: values.name.trim(),
      email: values.email.trim().toLowerCase(),
      password: values.password,
      callbackURL: "/verify-email",
    });
    if (error) {
      setFormError(
        error.status === 429
          ? "Too many attempts. Wait a minute and try again."
          : (error.message ?? "Registration failed."),
      );
      return;
    }
    if (requireVerification) {
      setPendingVerification(values.email);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  if (pendingVerification) {
    return (
      <Alert>
        <AlertTitle>Verify your email</AlertTitle>
        <AlertDescription>
          {emailDeliveryConfigured
            ? `We sent a verification link to ${pendingVerification}. Open it to activate your account.`
            : "Email delivery is not configured on this server, so no email was sent. Ask the administrator to configure email or to verify your account."}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4">
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <FormField id="name" label="Name" error={errors.name?.message}>
        <Input
          id="name"
          autoComplete="name"
          autoFocus
          aria-invalid={!!errors.name}
          {...register("name")}
        />
      </FormField>
      <FormField id="email" label="Email" error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          aria-invalid={!!errors.email}
          {...register("email")}
        />
      </FormField>
      <FormField
        id="password"
        label="Password"
        error={errors.password?.message}
        hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
      >
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          {...register("password")}
        />
      </FormField>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
