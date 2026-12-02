"use client";

import { CheckCircle2Icon, TriangleAlertIcon, XCircleIcon } from "lucide-react";
import type { TestRunView } from "@/features/requests/store/tabs-store";
import { cn } from "@/lib/utils";

export function testSummary(t: TestRunView | undefined) {
  if (!t) return null;
  const passed = t.tests.filter((x) => x.passed).length;
  return {
    passed,
    failed: t.tests.length - passed,
    total: t.tests.length,
    errors: t.errors.length,
  };
}

export function TestResultsView({ run }: { run: TestRunView }) {
  const s = testSummary(run)!;
  return (
    <div className="grid gap-4 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-3" aria-live="polite">
        <span className="font-medium">
          {s.total} test{s.total === 1 ? "" : "s"}
        </span>
        <span className="text-success">{s.passed} passed</span>
        <span className={cn(s.failed ? "text-destructive" : "text-muted-foreground")}>
          {s.failed} failed
        </span>
        {s.errors > 0 && (
          <span className="text-destructive">
            {s.errors} script error{s.errors === 1 ? "" : "s"}
          </span>
        )}
      </div>
      {run.errors.length > 0 && (
        <ul className="grid gap-1" aria-label="Script errors">
          {run.errors.map((e, i) => (
            <li
              key={i}
              className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2 py-1.5 font-mono text-destructive"
            >
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" /> {e}
            </li>
          ))}
        </ul>
      )}
      {run.tests.length > 0 ? (
        <ul className="divide-y rounded-md border" aria-label="Test results">
          {run.tests.map((t, i) => (
            <li key={i} className="grid gap-0.5 px-2 py-1.5">
              <span className="flex items-center gap-2">
                {t.passed ? (
                  <CheckCircle2Icon className="size-3.5 text-success" aria-label="Passed" />
                ) : (
                  <XCircleIcon className="size-3.5 text-destructive" aria-label="Failed" />
                )}
                <span className={cn(!t.passed && "text-destructive")}>{t.name}</span>
              </span>
              {t.error && <span className="pl-5.5 font-mono text-muted-foreground">{t.error}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">
          No tests ran. Add tests in the request&apos;s Tests tab.
        </p>
      )}
      <div className="grid gap-1">
        <p className="font-medium">Console</p>
        {run.logs.length === 0 ? (
          <p className="text-muted-foreground">No console output.</p>
        ) : (
          <pre className="max-h-64 overflow-auto rounded-md border bg-muted/30 p-2 font-mono text-[11px] whitespace-pre-wrap">
            {run.logs.map((l, i) => (
              <div
                key={i}
                className={cn(
                  l.level === "error" && "text-destructive",
                  l.level === "warn" && "text-warning",
                )}
              >
                {l.message}
              </div>
            ))}
          </pre>
        )}
      </div>
    </div>
  );
}
