"use client";

import { useQueryClient } from "@tanstack/react-query";
import { DownloadIcon, UploadIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { BackupPreview } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

export function DataSettings({
  workspaceId,
  workspaceName,
  canWrite,
  canReplace,
  canReadSecrets,
}: {
  workspaceId: string;
  workspaceName: string;
  canWrite: boolean;
  canReplace: boolean;
  canReadSecrets: boolean;
}) {
  const qc = useQueryClient();
  const [withSecrets, setWithSecrets] = useState(false);
  const [data, setData] = useState<unknown>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [confirmName, setConfirmName] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pick(file: File) {
    setPreview(null);
    setData(null);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const r = await apiFetch<{ preview: BackupPreview }>(
        `/api/workspaces/${workspaceId}/restore/preview`,
        { method: "POST", body: JSON.stringify({ data: parsed }) },
      );
      setData(parsed);
      setPreview(r.preview);
    } catch (err) {
      toast.error(
        err instanceof SyntaxError
          ? "The file is not valid JSON"
          : err instanceof Error
            ? err.message
            : "Invalid backup",
      );
    }
  }

  async function restore() {
    setBusy(true);
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/restore`, {
        method: "POST",
        body: JSON.stringify({ data, mode, confirmName }),
      });
      toast.success("Backup restored");
      setPreview(null);
      setData(null);
      setConfirmName("");
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Restore failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid max-w-2xl gap-6">
      <div className="grid gap-2">
        <h3 className="text-sm font-medium">Backup / export</h3>
        <p className="text-xs text-muted-foreground">
          Downloads every collection, folder, request, script, environment and variable in this
          workspace as a versioned JSON file.
        </p>
        {canReadSecrets && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={withSecrets} onCheckedChange={(v) => setWithSecrets(v === true)} />{" "}
            Include secret values and credentials (the file will contain them in plain text)
          </label>
        )}
        <div>
          <Button variant="outline" asChild>
            <a
              href={`/api/workspaces/${workspaceId}/backup${withSecrets ? "?secrets=1" : ""}`}
              download
            >
              <DownloadIcon /> Download backup
            </a>
          </Button>
        </div>
      </div>
      {canWrite && (
        <div className="grid gap-2">
          <h3 className="text-sm font-medium">Restore</h3>
          <p className="text-xs text-muted-foreground">
            Choose a POST_WOMAN backup file. Nothing changes until you review the contents and
            confirm.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="Backup file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void pick(f);
            }}
          />
          <div>
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <UploadIcon /> Choose backup file…
            </Button>
          </div>
          {preview && (
            <div className="grid gap-3 rounded-md border p-3 text-xs" aria-label="Backup preview">
              <p>
                Backup of <span className="font-medium">{preview.workspaceName}</span> from{" "}
                {new Date(preview.exportedAt).toLocaleString()} (format v{preview.version})
                {preview.secretsIncluded ? ", includes secrets" : ", secrets not included"}.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="font-medium">Collections ({preview.collections.length})</p>
                  <ul className="text-muted-foreground">
                    {preview.collections.map((c, i) => (
                      <li key={i}>
                        {c.name}: {c.requests} requests, {c.folders} folders
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-medium">Environments ({preview.environments.length})</p>
                  <ul className="text-muted-foreground">
                    {preview.environments.map((e, i) => (
                      <li key={i}>
                        {e.name}: {e.variables} variables
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <fieldset className="grid gap-1.5">
                <legend className="mb-1 font-medium">How to restore</legend>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === "merge"}
                    onChange={() => setMode("merge")}
                  />{" "}
                  Add alongside existing data (safe)
                </label>
                <label
                  className={
                    canReplace ? "flex items-center gap-2" : "flex items-center gap-2 opacity-50"
                  }
                >
                  <input
                    type="radio"
                    name="mode"
                    disabled={!canReplace}
                    checked={mode === "replace"}
                    onChange={() => setMode("replace")}
                  />{" "}
                  Replace all collections and environments in this workspace
                </label>
              </fieldset>
              {mode === "replace" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="confirm-name" className="text-destructive">
                    Type “{workspaceName}” to confirm replacement
                  </Label>
                  <Input
                    id="confirm-name"
                    value={confirmName}
                    onChange={(e) => setConfirmName(e.target.value)}
                  />
                </div>
              )}
              <div className="flex gap-2">
                <Button
                  variant={mode === "replace" ? "destructive" : "default"}
                  disabled={busy || (mode === "replace" && confirmName !== workspaceName)}
                  onClick={() => void restore()}
                >
                  {busy ? "Restoring…" : mode === "replace" ? "Replace and restore" : "Restore"}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setPreview(null);
                    setData(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
