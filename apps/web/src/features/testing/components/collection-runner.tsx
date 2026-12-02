"use client";

import {
  CheckCircle2Icon,
  CircleIcon,
  Loader2Icon,
  PlayIcon,
  SquareIcon,
  XCircleIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import type { ExecutionResult, HttpMethod, WorkspaceTree } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/features/collections/lib/api";
import { MethodBadge } from "@/features/requests/components/method-badge";
import { formatDuration } from "@/features/requests/lib/response";
import { useTabs } from "@/features/requests/store/tabs-context";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface RunItem {
  id: string;
  name: string;
  method: HttpMethod;
  path: string;
}

interface RunOutcome {
  status: "pending" | "running" | "passed" | "failed" | "error" | "skipped";
  httpStatus?: number;
  error?: string;
  ms?: number;
  tests?: { name: string; passed: boolean; error?: string }[];
  scriptErrors?: string[];
}

/** Requests in tree order: within each parent, folders first (depth-first), then requests. */
export function runOrder(
  tree: WorkspaceTree,
  collectionId: string,
  folderId: string | null,
): RunItem[] {
  const out: RunItem[] = [];
  const walk = (parent: string | null, path: string) => {
    for (const f of tree.folders.filter(
      (x) => x.collectionId === collectionId && x.parentFolderId === parent,
    ))
      walk(f.id, path ? `${path} / ${f.name}` : f.name);
    for (const r of tree.requests.filter(
      (x) => x.collectionId === collectionId && x.folderId === parent,
    ))
      out.push({ id: r.id, name: r.name, method: r.method, path });
  };
  walk(folderId, "");
  return out;
}

export function CollectionRunner({
  target,
  onClose,
}: {
  target: { collectionId: string; folderId: string | null; name: string; items: RunItem[] } | null;
  onClose: () => void;
}) {
  const workspaceId = useTabs((s) => s.workspaceId);
  const environmentId = useTabs((s) => s.activeEnvironmentId);
  const [outcomes, setOutcomes] = useState<Record<string, RunOutcome>>({});
  const [running, setRunning] = useState(false);
  const stopRef = useRef<AbortController | null>(null);
  const items = target?.items ?? [];

  async function run() {
    const controller = new AbortController();
    stopRef.current = controller;
    setRunning(true);
    setOutcomes(Object.fromEntries(items.map((i) => [i.id, { status: "pending" } as RunOutcome])));
    for (const item of items) {
      if (controller.signal.aborted) {
        setOutcomes((o) => ({ ...o, [item.id]: { status: "skipped" } }));
        continue;
      }
      setOutcomes((o) => ({ ...o, [item.id]: { status: "running" } }));
      try {
        const saved = await api.request(item.id);
        const res = await apiFetch<{
          result: ExecutionResult;
          scripts: { tests: RunOutcome["tests"]; errors: string[] } | null;
        }>(`/api/workspaces/${workspaceId}/execute`, {
          method: "POST",
          body: JSON.stringify({
            draft: saved.draft,
            requestId: saved.id,
            environmentId,
            name: saved.name,
          }),
          signal: controller.signal,
        });
        const tests = res.scripts?.tests ?? [];
        const scriptErrors = res.scripts?.errors ?? [];
        const failed = !res.result.ok || tests.some((t) => !t.passed) || scriptErrors.length > 0;
        setOutcomes((o) => ({
          ...o,
          [item.id]: {
            status: !res.result.ok ? "error" : failed ? "failed" : "passed",
            httpStatus: res.result.ok ? res.result.status : undefined,
            error: res.result.ok ? undefined : res.result.error.message,
            ms: res.result.timings.totalMs,
            tests,
            scriptErrors,
          },
        }));
      } catch (err) {
        setOutcomes((o) => ({
          ...o,
          [item.id]: {
            status: controller.signal.aborted ? "skipped" : "error",
            error: err instanceof Error ? err.message : "Failed",
          },
        }));
      }
    }
    setRunning(false);
  }

  const done = Object.values(outcomes);
  const allTests = done.flatMap((o) => o.tests ?? []);
  const summary = {
    requests: done.filter((o) => ["passed", "failed", "error"].includes(o.status)).length,
    passedTests: allTests.filter((t) => t.passed).length,
    failedTests: allTests.filter((t) => !t.passed).length,
    errors: done.filter((o) => o.status === "error").length,
    ms: done.reduce((n, o) => n + (o.ms ?? 0), 0),
  };

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(o) => {
        if (!o && !running) {
          setOutcomes({});
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Run “{target?.name}”</DialogTitle>
          <DialogDescription>
            Runs {items.length} request{items.length === 1 ? "" : "s"} in order with{" "}
            {environmentId ? "the active environment" : "no environment"}. Variables set by scripts
            carry over between requests.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          {running ? (
            <Button variant="outline" onClick={() => stopRef.current?.abort()}>
              <SquareIcon /> Stop
            </Button>
          ) : (
            <Button onClick={() => void run()} disabled={items.length === 0}>
              <PlayIcon /> Run
            </Button>
          )}
          {done.length > 0 && (
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {summary.requests}/{items.length} requests ·{" "}
              <span className="text-success">{summary.passedTests} tests passed</span> ·{" "}
              <span className={summary.failedTests ? "text-destructive" : ""}>
                {summary.failedTests} failed
              </span>{" "}
              · {summary.errors} errors · {formatDuration(summary.ms)}
            </p>
          )}
        </div>
        <ol className="divide-y rounded-md border text-xs" aria-label="Run results">
          {items.map((item) => {
            const o = outcomes[item.id];
            return (
              <li key={item.id} className="grid gap-1 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  {!o || o.status === "pending" || o.status === "skipped" ? (
                    <CircleIcon className="size-3.5 text-muted-foreground" />
                  ) : o.status === "running" ? (
                    <Loader2Icon className="size-3.5 animate-spin" />
                  ) : o.status === "passed" ? (
                    <CheckCircle2Icon className="size-3.5 text-success" />
                  ) : (
                    <XCircleIcon className="size-3.5 text-destructive" />
                  )}
                  <MethodBadge method={item.method} />
                  <span className="min-w-0 flex-1 truncate">
                    {item.path ? (
                      <span className="text-muted-foreground">{item.path} / </span>
                    ) : null}
                    {item.name}
                  </span>
                  {o?.httpStatus !== undefined && (
                    <span
                      className={cn(
                        "font-mono",
                        o.httpStatus < 400 ? "text-success" : "text-destructive",
                      )}
                    >
                      {o.httpStatus}
                    </span>
                  )}
                  {o?.ms !== undefined && (
                    <span className="w-16 text-right text-muted-foreground">
                      {formatDuration(o.ms)}
                    </span>
                  )}
                  {o?.status === "skipped" && (
                    <span className="text-muted-foreground">skipped</span>
                  )}
                </div>
                {o?.error && <p className="pl-6 text-destructive">{o.error}</p>}
                {o?.scriptErrors?.map((e, i) => (
                  <p key={i} className="pl-6 font-mono text-destructive">
                    {e}
                  </p>
                ))}
                {o?.tests && o.tests.length > 0 && (
                  <ul className="grid gap-0.5 pl-6">
                    {o.tests.map((t, i) => (
                      <li
                        key={i}
                        className={cn(t.passed ? "text-muted-foreground" : "text-destructive")}
                      >
                        {t.passed ? "✓" : "✗"} {t.name}
                        {t.error ? ` — ${t.error}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
