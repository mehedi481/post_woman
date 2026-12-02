"use client";

import { ShieldAlertIcon } from "lucide-react";
import { MAX_TIMEOUT_MS, type RequestSettings } from "@post-woman/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

function Row({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 border-b py-3 last:border-b-0">
      <div className="grid gap-0.5">
        <Label htmlFor={id} className="text-sm">
          {label}
        </Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

export function SettingsEditor({
  settings,
  onChange,
}: {
  settings: RequestSettings;
  onChange: (s: RequestSettings) => void;
}) {
  return (
    <div className="grid max-w-xl">
      <Row
        id="timeout"
        label="Timeout"
        hint={`Milliseconds before the request is aborted (max ${MAX_TIMEOUT_MS / 1000}s).`}
      >
        <Input
          id="timeout"
          type="number"
          min={100}
          max={MAX_TIMEOUT_MS}
          className="h-7 w-28 font-mono text-xs"
          value={settings.timeoutMs}
          onChange={(e) => {
            const n = Math.round(Number(e.target.value));
            if (Number.isFinite(n))
              onChange({ ...settings, timeoutMs: Math.min(Math.max(n, 100), MAX_TIMEOUT_MS) });
          }}
        />
      </Row>
      <Row
        id="follow"
        label="Follow redirects"
        hint="Follow 3xx responses automatically. Every hop is security-checked again."
      >
        <Switch
          id="follow"
          checked={settings.followRedirects}
          onCheckedChange={(v) => onChange({ ...settings, followRedirects: v })}
        />
      </Row>
      <Row
        id="max-redirects"
        label="Maximum redirects"
        hint="Stops with an error after this many hops (0–20)."
      >
        <Input
          id="max-redirects"
          type="number"
          min={0}
          max={20}
          disabled={!settings.followRedirects}
          className="h-7 w-28 font-mono text-xs"
          value={settings.maxRedirects}
          onChange={(e) => {
            const n = Math.round(Number(e.target.value));
            if (Number.isFinite(n))
              onChange({ ...settings, maxRedirects: Math.min(Math.max(n, 0), 20) });
          }}
        />
      </Row>
      <Row
        id="verify-ssl"
        label="Verify SSL certificates"
        hint="Reject servers with invalid, expired or self-signed certificates."
      >
        <Switch
          id="verify-ssl"
          checked={settings.verifySsl}
          onCheckedChange={(v) => onChange({ ...settings, verifySsl: v })}
        />
      </Row>
      {!settings.verifySsl && (
        <Alert variant="destructive" className="mt-2">
          <ShieldAlertIcon />
          <AlertDescription>
            SSL verification is off for this request. Responses could be intercepted or forged. Only
            use this for test servers you control.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
