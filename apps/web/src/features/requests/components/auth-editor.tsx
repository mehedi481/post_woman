"use client";

import type { RequestAuth } from "@post-woman/shared";
import { FormField } from "@/components/form-field";
import { SecretInput } from "@/components/secret-input";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { KeyValueEditor } from "./key-value-editor";

const TYPES: { value: RequestAuth["type"]; label: string }[] = [
  { value: "inherit", label: "Inherit from parent" },
  { value: "none", label: "No auth" },
  { value: "bearer", label: "Bearer token" },
  { value: "basic", label: "Basic auth" },
  { value: "apikey", label: "API key" },
  { value: "custom", label: "Custom headers" },
];

function defaultsFor(type: RequestAuth["type"]): RequestAuth {
  switch (type) {
    case "bearer":
      return { type, token: "" };
    case "basic":
      return { type, username: "", password: "" };
    case "apikey":
      return { type, key: "", value: "", in: "header" };
    case "custom":
      return { type, headers: [] };
    default:
      return { type };
  }
}

export function AuthEditor({
  auth,
  onChange,
  inheritHint,
  allowInherit = true,
}: {
  auth: RequestAuth;
  onChange: (auth: RequestAuth) => void;
  inheritHint?: string;
  allowInherit?: boolean;
}) {
  return (
    <div className="grid max-w-xl gap-4">
      <FormField id="auth-type" label="Type">
        <Select
          value={auth.type}
          onValueChange={(v) => onChange(defaultsFor(v as RequestAuth["type"]))}
        >
          <SelectTrigger id="auth-type" size="sm" className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPES.filter((t) => allowInherit || t.value !== "inherit").map((t) => (
              <SelectItem key={t.value} value={t.value}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>

      {auth.type === "inherit" && (
        <p className="text-xs text-muted-foreground">
          {inheritHint ??
            "Uses the authorization of the parent folder or collection. Requests outside a collection send no authorization."}
        </p>
      )}
      {auth.type === "none" && (
        <p className="text-xs text-muted-foreground">No authorization is sent with this request.</p>
      )}

      {auth.type === "bearer" && (
        <FormField
          id="auth-token"
          label="Token"
          hint="Sent as Authorization: Bearer <token>. Supports {{variables}}."
        >
          <SecretInput
            id="auth-token"
            value={auth.token}
            onChange={(e) => onChange({ ...auth, token: e.target.value })}
          />
        </FormField>
      )}

      {auth.type === "basic" && (
        <>
          <FormField id="auth-user" label="Username">
            <Input
              id="auth-user"
              className="font-mono text-xs"
              autoComplete="off"
              value={auth.username}
              onChange={(e) => onChange({ ...auth, username: e.target.value })}
            />
          </FormField>
          <FormField
            id="auth-pass"
            label="Password"
            hint="Encoded as Base64(username:password) in the Authorization header."
          >
            <SecretInput
              id="auth-pass"
              value={auth.password}
              onChange={(e) => onChange({ ...auth, password: e.target.value })}
            />
          </FormField>
        </>
      )}

      {auth.type === "apikey" && (
        <>
          <FormField id="auth-key" label="Key">
            <Input
              id="auth-key"
              className="font-mono text-xs"
              placeholder="X-API-Key"
              value={auth.key}
              onChange={(e) => onChange({ ...auth, key: e.target.value })}
            />
          </FormField>
          <FormField id="auth-value" label="Value">
            <SecretInput
              id="auth-value"
              value={auth.value}
              onChange={(e) => onChange({ ...auth, value: e.target.value })}
            />
          </FormField>
          <FormField id="auth-in" label="Add to">
            <Select
              value={auth.in}
              onValueChange={(v) => onChange({ ...auth, in: v as "header" | "query" })}
            >
              <SelectTrigger id="auth-in" size="sm" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="header">Header</SelectItem>
                <SelectItem value="query">Query parameter</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
        </>
      )}

      {auth.type === "custom" && (
        <KeyValueEditor
          label="Authentication headers"
          rows={auth.headers}
          onChange={(headers) => onChange({ ...auth, headers })}
          keyPlaceholder="Header"
          showDescription={false}
        />
      )}
    </div>
  );
}
