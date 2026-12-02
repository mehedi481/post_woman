"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { parseCurl } from "@post-woman/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useTabsStore } from "@/features/requests/store/tabs-context";
import { api, useInvalidate } from "../lib/api";

const MAX_IMPORT_FILE = 20 * 1024 * 1024;

export function ImportDialog({
  open,
  onOpenChange,
  workspaceId,
  canWrite,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  workspaceId: string;
  canWrite: boolean;
}) {
  const store = useTabsStore();
  const invalidate = useInvalidate();
  const [curl, setCurl] = useState("");
  const [curlError, setCurlError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function importCurl() {
    const r = parseCurl(curl);
    if (!r.ok) {
      setCurlError(r.error);
      return;
    }
    const url = r.draft.url.replace(/^https?:\/\//, "").split("?")[0] ?? "Imported request";
    store.getState().openNewTab({ name: url.slice(0, 80) || "Imported request", draft: r.draft });
    if (r.warnings.length)
      toast.warning(`Imported with warnings:\n${r.warnings.join("\n")}`, { duration: 10_000 });
    else toast.success("cURL command imported");
    setCurl("");
    setCurlError(null);
    onOpenChange(false);
  }

  async function importFile(file: File) {
    if (file.size > MAX_IMPORT_FILE) {
      toast.error("File is larger than 20 MB");
      return;
    }
    setBusy(true);
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error("The file is not valid JSON");
      }
      const r = await api.importData(workspaceId, data);
      await invalidate.tree(workspaceId);
      toast.success(
        `Imported ${r.collectionIds.length} collection(s) from ${r.source === "postman" ? "Postman" : "POST_WOMAN"}`,
      );
      if (r.warnings.length) toast.warning(r.warnings.slice(0, 8).join("\n"), { duration: 10_000 });
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Import</DialogTitle>
          <DialogDescription>Paste a cURL command, or import a collection file.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="curl">
          <TabsList variant="line">
            <TabsTrigger value="curl">cURL</TabsTrigger>
            <TabsTrigger value="file" disabled={!canWrite}>
              Collection file
            </TabsTrigger>
          </TabsList>
          <TabsContent value="curl" className="grid gap-3 pt-3">
            <Textarea
              aria-label="cURL command"
              rows={8}
              className="font-mono text-xs"
              placeholder={
                "curl 'https://api.example.com/users' \\\n  -H 'Authorization: Bearer …'"
              }
              value={curl}
              onChange={(e) => {
                setCurl(e.target.value);
                setCurlError(null);
              }}
            />
            {curlError && (
              <Alert variant="destructive">
                <AlertDescription>{curlError}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button onClick={importCurl} disabled={!curl.trim()}>
                Import as new request
              </Button>
            </DialogFooter>
          </TabsContent>
          <TabsContent value="file" className="grid gap-3 pt-3">
            <p className="text-xs text-muted-foreground">
              Supported: POST_WOMAN collection exports (
              <code className="font-mono">.post_woman.json</code>) and Postman Collection v2.0/v2.1
              JSON. The file is validated before anything is saved.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Collection JSON file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void importFile(f);
              }}
            />
            <div>
              <Button variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
                {busy ? "Importing…" : "Choose file…"}
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
