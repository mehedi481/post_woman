"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { SecretInput } from "@/components/secret-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { apiFetch } from "@/lib/api-client";

interface ProxyView {
  enabled: boolean;
  url: string;
  username: string;
  hasPassword: boolean;
}

function ProxyForm({
  workspaceId,
  initial,
  canEdit,
  onSaved,
}: {
  workspaceId: string;
  initial: ProxyView;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [url, setUrl] = useState(initial.url);
  const [username, setUsername] = useState(initial.username);
  const [password, setPassword] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid max-w-lg gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await apiFetch(`/api/workspaces/${workspaceId}/proxy`, {
            method: "PUT",
            body: JSON.stringify({ enabled, url, username, password }),
          });
          toast.success("Proxy settings saved");
          onSaved();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Save failed");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <Switch
          checked={enabled}
          disabled={!canEdit}
          onCheckedChange={setEnabled}
          aria-label="Use proxy"
        />{" "}
        Send requests through a proxy
      </label>
      <div className="grid gap-1.5">
        <Label htmlFor="proxy-url">Proxy URL</Label>
        <Input
          id="proxy-url"
          className="font-mono text-xs"
          placeholder="http://proxy.internal:3128"
          value={url}
          readOnly={!canEdit}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="proxy-user">Username</Label>
          <Input
            id="proxy-user"
            autoComplete="off"
            value={username}
            readOnly={!canEdit}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="proxy-pass">Password</Label>
          <SecretInput
            id="proxy-pass"
            placeholder={initial.hasPassword ? "•••••••• (unchanged)" : ""}
            value={password ?? ""}
            readOnly={!canEdit}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Applies to HTTP requests in this workspace. The password is encrypted and never shown again.
        The proxy host must pass the same destination security checks as requests.
      </p>
      {canEdit && (
        <div>
          <Button type="submit" disabled={busy}>
            Save proxy
          </Button>
        </div>
      )}
    </form>
  );
}

export function ProxySettings({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const { data, refetch } = useQuery({
    queryKey: ["proxy", workspaceId],
    queryFn: () =>
      apiFetch<{ proxy: ProxyView }>(`/api/workspaces/${workspaceId}/proxy`).then((r) => r.proxy),
  });
  if (!data) return <p className="text-xs text-muted-foreground">Loading…</p>;
  return (
    <ProxyForm
      key={JSON.stringify(data)}
      workspaceId={workspaceId}
      initial={data}
      canEdit={canEdit}
      onSaved={() => void refetch()}
    />
  );
}
