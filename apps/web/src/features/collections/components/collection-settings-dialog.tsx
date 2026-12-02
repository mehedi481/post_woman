"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import type { CollectionDetail, RequestAuth } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  toInputs,
  toRows,
  VariablesTable,
  type VariableRow,
} from "@/features/environments/components/variables-table";
import { AuthEditor } from "@/features/requests/components/auth-editor";
import { ScriptEditor } from "@/features/testing/components/script-editor";
import { ApiError } from "@/lib/api-client";
import { api, keys, useInvalidate } from "../lib/api";

export function CollectionSettingsDialog({
  collectionId,
  workspaceId,
  canWrite,
  onClose,
}: {
  collectionId: string | null;
  workspaceId: string;
  canWrite: boolean;
  onClose: () => void;
}) {
  const { data, isLoading, refetch } = useQuery({
    queryKey: keys.collection(collectionId ?? ""),
    queryFn: () => api.collection(collectionId!),
    enabled: collectionId !== null,
  });
  return (
    <Dialog open={collectionId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Collection settings</DialogTitle>
        </DialogHeader>
        {isLoading || !data ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <CollectionForm
            key={`${data.id}:${data.version}`}
            data={data}
            workspaceId={workspaceId}
            canWrite={canWrite}
            onClose={onClose}
            refetch={() => void refetch()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CollectionForm({
  data,
  workspaceId,
  canWrite,
  onClose,
  refetch,
}: {
  data: CollectionDetail;
  workspaceId: string;
  canWrite: boolean;
  onClose: () => void;
  refetch: () => void;
}) {
  const invalidate = useInvalidate();
  const [name, setName] = useState(data.name);
  const [description, setDescription] = useState(data.description ?? "");
  const [auth, setAuth] = useState<RequestAuth>(data.auth);
  const [rows, setRows] = useState<VariableRow[]>(() => toRows(data.variables));
  const [scripts, setScripts] = useState(data.scripts);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const updated = await api.updateCollection(
        data.id,
        canWrite
          ? {
              name,
              description: description || null,
              auth,
              scripts,
              variables: toInputs(rows),
              expectedVersion: data.version,
            }
          : { variables: toInputs(rows), expectedVersion: data.version },
      );
      void updated;
      await invalidate.tree(workspaceId);
      refetch();
      toast.success("Collection saved");
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONFLICT") {
        toast.error(err.message, { action: { label: "Reload", onClick: refetch } });
      } else toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Tabs defaultValue="general">
        <TabsList variant="line">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="auth">Authorization</TabsTrigger>
          <TabsTrigger value="variables">Variables</TabsTrigger>
          <TabsTrigger value="scripts">Scripts</TabsTrigger>
        </TabsList>
        <TabsContent value="general" className="grid gap-4 pt-4">
          <div className="grid gap-1.5">
            <Label htmlFor="col-name">Name</Label>
            <Input
              id="col-name"
              value={name}
              readOnly={!canWrite}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="col-desc">Description</Label>
            <Textarea
              id="col-desc"
              rows={4}
              value={description}
              readOnly={!canWrite}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </TabsContent>
        <TabsContent value="auth" className="pt-4">
          <p className="mb-3 text-xs text-muted-foreground">
            Requests and folders set to “Inherit from parent” use this authorization.
          </p>
          {data.authRedacted && (
            <p className="mb-3 text-xs text-warning">
              Credentials are hidden because you don&apos;t have access to secrets.
            </p>
          )}
          <fieldset disabled={!canWrite}>
            <AuthEditor auth={auth} onChange={setAuth} allowInherit={false} />
          </fieldset>
        </TabsContent>
        <TabsContent value="variables" className="pt-4">
          <p className="mb-3 text-xs text-muted-foreground">
            Collection variables override globals and are overridden by the active environment. Use
            them as <code className="font-mono">{"{{name}}"}</code>.
          </p>
          <VariablesTable
            label="Collection variables"
            rows={rows}
            onChange={setRows}
            canEditShared={canWrite}
          />
        </TabsContent>
        <TabsContent value="scripts" className="grid gap-4 pt-4">
          <p className="text-xs text-muted-foreground">
            Collection scripts run before folder and request scripts for every request in this
            collection.
          </p>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Pre-request</span>
            <div className="h-48">
              <ScriptEditor
                kind="pre"
                value={scripts.preRequest}
                readOnly={!canWrite}
                onChange={(v) => setScripts({ ...scripts, preRequest: v })}
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Tests</span>
            <div className="h-48">
              <ScriptEditor
                kind="test"
                value={scripts.test}
                readOnly={!canWrite}
                onChange={(v) => setScripts({ ...scripts, test: v })}
              />
            </div>
          </div>
        </TabsContent>
      </Tabs>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}
