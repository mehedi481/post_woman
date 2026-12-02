"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GlobeIcon, PlusIcon, Trash2Icon, VariableIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { EnvironmentDetail } from "@post-woman/shared";
import { ConfirmDialog, type ConfirmOptions } from "@/components/confirm-dialog";
import { PromptDialog, type PromptOptions } from "@/components/prompt-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api, keys, useEnvironments, useInvalidate } from "@/features/collections/lib/api";
import { useTabs } from "@/features/requests/store/tabs-context";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { toInputs, toRows, VariablesTable, type VariableRow } from "./variables-table";

function EnvironmentEditor({
  env,
  canWrite,
  workspaceId,
  onDeleted,
}: {
  env: EnvironmentDetail;
  canWrite: boolean;
  workspaceId: string;
  onDeleted: () => void;
}) {
  const invalidate = useInvalidate();
  const qc = useQueryClient();
  const [name, setName] = useState(env.name);
  const [rows, setRows] = useState<VariableRow[]>(() => toRows(env.variables));
  const [version, setVersion] = useState(env.version);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);

  async function save() {
    setSaving(true);
    try {
      const updated = await api.updateEnvironment(env.id, {
        ...(canWrite && env.kind === "STANDARD" && name !== env.name ? { name } : {}),
        variables: toInputs(rows),
        expectedVersion: version,
      });
      setRows(toRows(updated.variables));
      setVersion(updated.version);
      setDirty(false);
      await invalidate.environments(workspaceId);
      // Refresh variable previews (URL highlighting) that read this environment.
      void qc.invalidateQueries({ queryKey: keys.environment(env.id) });
      toast.success("Environment saved");
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONFLICT") {
        toast.error(`${err.message} Your edits are kept here; copy them before reloading.`);
      } else toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-6 py-3">
        {env.kind === "GLOBALS" ? (
          <h2 className="text-base font-semibold">Globals</h2>
        ) : (
          <Input
            aria-label="Environment name"
            className="h-8 max-w-xs font-medium"
            value={name}
            readOnly={!canWrite}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
          />
        )}
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {saving ? "Saving…" : dirty ? "Unsaved changes" : ""}
        </span>
        <div className="ml-auto flex gap-2">
          {canWrite && env.kind === "STANDARD" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setConfirm({
                  title: `Delete environment “${env.name}”?`,
                  description: "Its variables will be removed for everyone in this workspace.",
                  confirmLabel: "Delete",
                  destructive: true,
                  onConfirm: async () => {
                    await api.deleteEnvironment(env.id);
                    await invalidate.environments(workspaceId);
                    onDeleted();
                  },
                })
              }
            >
              <Trash2Icon /> Delete
            </Button>
          )}
          <Button size="sm" onClick={save} disabled={!dirty || saving}>
            Save
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <p className="mb-3 max-w-2xl text-xs text-muted-foreground">
          {env.kind === "GLOBALS"
            ? "Global variables apply to every request in this workspace and have the lowest precedence."
            : "Select this environment in the sidebar to use its variables. Precedence: Global < Collection < Environment."}{" "}
          Initial values are shared with the workspace; current values are private to you and
          override initial values. Secret values are encrypted at rest and hidden from viewers.
        </p>
        <VariablesTable
          label={`${env.name} variables`}
          rows={rows}
          canEditShared={canWrite}
          onChange={(r) => {
            setRows(r);
            setDirty(true);
          }}
        />
      </div>
      <ConfirmDialog options={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

export function EnvironmentsManager({
  workspaceId,
  canWrite,
}: {
  workspaceId: string;
  canWrite: boolean;
}) {
  const { data: envs, isLoading } = useEnvironments(workspaceId);
  const invalidate = useInvalidate();
  const activeEnvironmentId = useTabs((s) => s.activeEnvironmentId);
  const [selected, setSelected] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<PromptOptions | null>(null);
  // Ignore a selection whose environment was deleted.
  const validSelected = selected && envs?.some((e) => e.id === selected) ? selected : null;
  const selectedId = validSelected ?? activeEnvironmentId ?? envs?.[0]?.id ?? null;
  const detail = useQuery({
    queryKey: keys.environment(selectedId ?? ""),
    queryFn: () => api.environment(selectedId!),
    enabled: !!selectedId,
  });

  return (
    <div className="flex h-full min-h-0">
      <nav aria-label="Environments" className="flex w-60 shrink-0 flex-col border-r">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <h1 className="text-sm font-semibold">Environments</h1>
          {canWrite && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="New environment"
              onClick={() =>
                setPrompt({
                  title: "New environment",
                  label: "Name",
                  confirmLabel: "Create",
                  onSubmit: async (name) => {
                    const e = await api.createEnvironment(workspaceId, name);
                    await invalidate.environments(workspaceId);
                    setSelected(e.id);
                  },
                })
              }
            >
              <PlusIcon />
            </Button>
          )}
        </div>
        <ul className="grid gap-px p-1.5">
          {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-7" />)}
          {envs?.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                aria-current={e.id === selectedId ? "true" : undefined}
                onClick={() => setSelected(e.id)}
                className={cn(
                  "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent",
                  e.id === selectedId && "bg-accent font-medium",
                )}
              >
                {e.kind === "GLOBALS" ? (
                  <GlobeIcon className="size-3.5 text-muted-foreground" />
                ) : (
                  <VariableIcon className="size-3.5 text-muted-foreground" />
                )}
                <span className="truncate">{e.name}</span>
                <span className="ml-auto text-[10px] text-muted-foreground">{e.variableCount}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {detail.data ? (
        <EnvironmentEditor
          key={`${detail.data.id}:${detail.dataUpdatedAt}`}
          env={detail.data}
          canWrite={canWrite}
          workspaceId={workspaceId}
          onDeleted={() => setSelected(null)}
        />
      ) : (
        <div className="flex-1 p-6">{detail.isLoading && <Skeleton className="h-40 w-full" />}</div>
      )}
      <PromptDialog options={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}
