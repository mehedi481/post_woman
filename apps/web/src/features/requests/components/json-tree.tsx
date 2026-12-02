"use client";

import { ChevronRightIcon, CopyIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function pathFor(parent: string, key: string | number): string {
  if (typeof key === "number") return `${parent}[${key}]`;
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}

function matches(v: Json, key: string, q: string): boolean {
  if (key.toLowerCase().includes(q)) return true;
  if (v === null || typeof v !== "object") return String(v).toLowerCase().includes(q);
  return Object.entries(v).some(([k, c]) => matches(c, k, q));
}

function Scalar({ v }: { v: Json }) {
  if (v === null) return <span className="text-muted-foreground">null</span>;
  if (typeof v === "string")
    return <span className="break-all text-method-get">&quot;{v}&quot;</span>;
  if (typeof v === "number") return <span className="text-method-put">{v}</span>;
  return <span className="text-method-patch">{String(v)}</span>;
}

function Node({
  name,
  value,
  path,
  depth,
  query,
  expandAll,
}: {
  name: string | number | null;
  value: Json;
  path: string;
  depth: number;
  query: string;
  expandAll: boolean | null;
}) {
  const isObj = value !== null && typeof value === "object";
  const [open, setOpen] = useState(depth < 2);
  const effectiveOpen = query ? true : (expandAll ?? open);
  if (query && !matches(value, name === null ? "" : String(name), query)) return null;
  const entries: [string | number, Json][] = isObj
    ? Array.isArray(value)
      ? value.map((v, i) => [i, v] as [number, Json])
      : Object.entries(value)
    : [];
  const label =
    name === null ? null : (
      <span
        className={cn(
          "text-foreground",
          query && String(name).toLowerCase().includes(query) && "bg-warning/30",
        )}
      >
        {typeof name === "number" ? name : `"${name}"`}
      </span>
    );
  const copyPath = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(path);
    toast.success(`Copied ${path}`);
  };
  return (
    <li role="treeitem" aria-expanded={isObj ? effectiveOpen : undefined} aria-selected={false}>
      <div
        className="group flex items-start gap-1 rounded px-1 hover:bg-accent/40"
        style={{ paddingLeft: depth * 14 }}
      >
        {isObj ? (
          <button
            type="button"
            className="flex items-center gap-1 text-left"
            onClick={() => setOpen(!effectiveOpen)}
            aria-label={`${effectiveOpen ? "Collapse" : "Expand"} ${path}`}
          >
            <ChevronRightIcon
              className={cn(
                "size-3 shrink-0 text-muted-foreground transition-transform",
                effectiveOpen && "rotate-90",
              )}
            />
            {label}
            {label && <span className="text-muted-foreground">:</span>}
            <span className="text-muted-foreground">
              {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
            </span>
          </button>
        ) : (
          <span className="flex min-w-0 items-start gap-1 pl-4">
            {label}
            {label && <span className="text-muted-foreground">:</span>}
            <Scalar v={value} />
          </span>
        )}
        <button
          type="button"
          aria-label={`Copy path ${path}`}
          className="ml-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          onClick={copyPath}
        >
          <CopyIcon className="size-3 text-muted-foreground" />
        </button>
      </div>
      {isObj && effectiveOpen && (
        <ul role="group">
          {entries.slice(0, 2000).map(([k, v]) => (
            <Node
              key={k}
              name={k}
              value={v}
              path={pathFor(path, k)}
              depth={depth + 1}
              query={query}
              expandAll={expandAll}
            />
          ))}
          {entries.length > 2000 && (
            <li className="text-muted-foreground" style={{ paddingLeft: (depth + 1) * 14 + 16 }}>
              … {entries.length - 2000} more
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

/** Collapsible JSON tree with search and copyable JSON paths. */
export function JsonTree({ text }: { text: string }) {
  const parsed = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.parse(text) as Json };
    } catch {
      return { ok: false as const };
    }
  }, [text]);
  const [query, setQuery] = useState("");
  const [expandAll, setExpandAll] = useState<boolean | null>(null);
  if (!parsed.ok)
    return <p className="p-3 text-xs text-warning">The response is not valid JSON.</p>;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b px-2 py-1">
        <input
          aria-label="Search JSON"
          placeholder="Search keys and values"
          className="h-6 flex-1 rounded border bg-background px-2 text-xs outline-none focus:ring-2 focus:ring-ring/40"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className="text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setExpandAll(true)}
        >
          Expand all
        </button>
        <button
          type="button"
          className="text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setExpandAll(false)}
        >
          Collapse all
        </button>
      </div>
      <ul
        role="tree"
        aria-label="JSON tree"
        className="min-h-0 flex-1 overflow-auto p-2 font-mono text-xs leading-5"
      >
        <Node
          name={null}
          value={parsed.value}
          path="$"
          depth={0}
          query={query.trim().toLowerCase()}
          expandAll={expandAll}
        />
      </ul>
    </div>
  );
}
