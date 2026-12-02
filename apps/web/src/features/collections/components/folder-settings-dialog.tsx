"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import type { FolderDetail, RequestAuth } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthEditor } from "@/features/requests/components/auth-editor";
import { ScriptEditor } from "@/features/testing/components/script-editor";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, keys } from "../lib/api";

export function FolderSettingsDialog({
  folderId,
  canWrite,
  onClose,
}: {
  folderId: string | null;
  canWrite: boolean;
  onClose: () => void;
}) {
  const { data, refetch } = useQuery({
    queryKey: keys.folder(folderId ?? ""),
    queryFn: () => api.folder(folderId!),
    enabled: folderId !== null,
  });
  return (
    <Dialog open={folderId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Folder settings{data ? ` · ${data.name}` : ""}</DialogTitle>
        </DialogHeader>
        {!data ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <FolderForm
            key={`${data.id}:${data.version}`}
            data={data}
            canWrite={canWrite}
            onClose={onClose}
            onSaved={() => void refetch()}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FolderForm({
  data,
  canWrite,
  onClose,
  onSaved,
}: {
  data: FolderDetail;
  canWrite: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [auth, setAuth] = useState<RequestAuth>(data.auth);
  const [scripts, setScripts] = useState(data.scripts);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Tabs defaultValue="auth">
        <TabsList variant="line">
          <TabsTrigger value="auth">Authorization</TabsTrigger>
          <TabsTrigger value="scripts">Scripts</TabsTrigger>
        </TabsList>
        <TabsContent value="auth" className="pt-4">
          <fieldset disabled={!canWrite}>
            {data.authRedacted && (
              <p className="mb-3 text-xs text-warning">
                Credentials are hidden because you don&apos;t have access to secrets.
              </p>
            )}
            <AuthEditor
              auth={auth}
              onChange={setAuth}
              inheritHint="Uses the authorization of the parent folder or the collection."
            />
          </fieldset>
        </TabsContent>
        <TabsContent value="scripts" className="grid gap-3 pt-4">
          <span className="text-sm font-medium">Pre-request</span>
          <div className="h-40">
            <ScriptEditor
              kind="pre"
              value={scripts.preRequest}
              readOnly={!canWrite}
              onChange={(v) => setScripts({ ...scripts, preRequest: v })}
            />
          </div>
          <span className="text-sm font-medium">Tests</span>
          <div className="h-40">
            <ScriptEditor
              kind="test"
              value={scripts.test}
              readOnly={!canWrite}
              onChange={(v) => setScripts({ ...scripts, test: v })}
            />
          </div>
        </TabsContent>
      </Tabs>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {canWrite ? "Cancel" : "Close"}
        </Button>
        {canWrite && (
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.updateFolder(data.id, { auth, scripts, expectedVersion: data.version });
                onSaved();
                toast.success("Folder saved");
                onClose();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Save failed");
              } finally {
                setBusy(false);
              }
            }}
          >
            Save
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
