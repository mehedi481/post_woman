"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { CookieRecord } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

type CookieView = CookieRecord & { id: string };
const key = (wid: string) => ["cookies", wid] as const;

function emptyForm(): Omit<CookieRecord, "hostOnly"> & { replaceId?: string } {
  return {
    name: "",
    value: "",
    domain: "",
    path: "/",
    expiresAt: null,
    secure: false,
    httpOnly: false,
    sameSite: null,
  };
}

/** Per-user, per-workspace server-side cookie jar used when sending requests. */
export function CookieManager({
  open,
  onOpenChange,
  workspaceId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  workspaceId: string;
}) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: key(workspaceId),
    queryFn: () =>
      apiFetch<{ cookies: CookieView[] }>(`/api/workspaces/${workspaceId}/cookies`).then(
        (r) => r.cookies,
      ),
    enabled: open,
  });
  const [form, setForm] = useState<ReturnType<typeof emptyForm> | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: key(workspaceId) });
  const domains = [...new Set((data ?? []).map((c) => c.domain))];

  async function save() {
    if (!form) return;
    try {
      await apiFetch(`/api/workspaces/${workspaceId}/cookies`, {
        method: "POST",
        body: JSON.stringify({
          ...form,
          hostOnly: !form.domain.startsWith("."),
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
        }),
      });
      setForm(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save cookie");
    }
  }

  async function remove(path: string) {
    try {
      await apiFetch(path, { method: "DELETE" });
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Cookies</DialogTitle>
          <DialogDescription>
            Cookies are stored on the server for you in this workspace only and sent with matching
            requests. Values are encrypted at rest.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setForm(emptyForm())}>
            <PlusIcon /> Add cookie
          </Button>
          {data && data.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void remove(`/api/workspaces/${workspaceId}/cookies`)}
            >
              <Trash2Icon /> Clear all
            </Button>
          )}
        </div>
        {form && (
          <form
            className="grid gap-3 rounded-md border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1">
                <Label htmlFor="ck-name">Name</Label>
                <Input
                  id="ck-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="ck-value">Value</Label>
                <Input
                  id="ck-value"
                  className="font-mono text-xs"
                  value={form.value}
                  onChange={(e) => setForm({ ...form, value: e.target.value })}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="ck-domain">Domain</Label>
                <Input
                  id="ck-domain"
                  placeholder="api.example.com or .example.com"
                  value={form.domain}
                  onChange={(e) => setForm({ ...form, domain: e.target.value })}
                  required
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="ck-path">Path</Label>
                <Input
                  id="ck-path"
                  value={form.path}
                  onChange={(e) => setForm({ ...form, path: e.target.value })}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="ck-exp">Expires (empty = session)</Label>
                <Input
                  id="ck-exp"
                  type="datetime-local"
                  value={form.expiresAt ? form.expiresAt.slice(0, 16) : ""}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value || null })}
                />
              </div>
              <div className="flex items-end gap-4 pb-1 text-sm">
                <label className="flex items-center gap-1.5">
                  <Checkbox
                    checked={form.secure}
                    onCheckedChange={(v) => setForm({ ...form, secure: v === true })}
                  />{" "}
                  Secure
                </label>
                <label className="flex items-center gap-1.5">
                  <Checkbox
                    checked={form.httpOnly}
                    onCheckedChange={(v) => setForm({ ...form, httpOnly: v === true })}
                  />{" "}
                  HttpOnly
                </label>
              </div>
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm">
                Save cookie
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setForm(null)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {isLoading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : !data?.length ? (
          <p className="text-xs text-muted-foreground">
            No cookies yet. Cookies set by responses are stored automatically.
          </p>
        ) : (
          domains.map((d) => (
            <section key={d} className="grid gap-1">
              <div className="flex items-center justify-between">
                <h3 className="font-mono text-xs font-medium">{d}</h3>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    void remove(
                      `/api/workspaces/${workspaceId}/cookies?domain=${encodeURIComponent(d)}`,
                    )
                  }
                >
                  Clear domain
                </Button>
              </div>
              <ul className="divide-y rounded-md border text-xs" aria-label={`Cookies for ${d}`}>
                {data
                  .filter((c) => c.domain === d)
                  .map((c) => (
                    <li
                      key={c.id}
                      className="grid grid-cols-[1fr_2fr_auto_auto] items-center gap-2 px-2 py-1.5"
                    >
                      <span className="truncate font-mono font-medium">{c.name}</span>
                      <span className="truncate font-mono text-muted-foreground" title={c.value}>
                        {c.value}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {c.path} ·{" "}
                        {c.expiresAt ? new Date(c.expiresAt).toLocaleString() : "session"}
                        {c.secure ? " · Secure" : ""}
                        {c.httpOnly ? " · HttpOnly" : ""}
                      </span>
                      <span className="flex">
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`Edit ${c.name}`}
                          onClick={() =>
                            setForm({
                              ...c,
                              domain: c.hostOnly ? c.domain : `.${c.domain}`,
                              replaceId: c.id,
                            })
                          }
                        >
                          <PencilIcon />
                        </Button>
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`Delete ${c.name}`}
                          onClick={() => void remove(`/api/cookies/${c.id}`)}
                        >
                          <Trash2Icon />
                        </Button>
                      </span>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        )}
      </DialogContent>
    </Dialog>
  );
}
