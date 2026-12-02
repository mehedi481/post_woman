"use client";

import { ListIcon, TextIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { KeyValue } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { newId } from "@/lib/id";
import { cn } from "@/lib/utils";

export const cellInput =
  "h-7 w-full min-w-0 bg-transparent px-2 font-mono text-xs outline-none placeholder:text-muted-foreground/60 focus:bg-accent/40";

function toBulk(rows: KeyValue[]): string {
  return rows
    .filter((r) => r.key || r.value)
    .map((r) => `${r.enabled ? "" : "// "}${r.key}: ${r.value}`)
    .join("\n");
}

function fromBulk(text: string, previous: KeyValue[]): KeyValue[] {
  return text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")
    .map((line, i) => {
      const disabled = line.trimStart().startsWith("//");
      const body = disabled ? line.trimStart().slice(2).trimStart() : line;
      const idx = body.indexOf(":");
      const key = (idx < 0 ? body : body.slice(0, idx)).trim();
      const value = idx < 0 ? "" : body.slice(idx + 1).trimStart();
      return { id: previous[i]?.id ?? newId(), key, value, enabled: !disabled };
    });
}

export function KeyValueEditor({
  rows,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
  showDescription = true,
  label,
  readOnly,
}: {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  showDescription?: boolean;
  label: string;
  readOnly?: boolean;
}) {
  const [bulk, setBulk] = useState(false);
  const [bulkText, setBulkText] = useState("");
  // The trailing blank row has a stable id; typing in it commits a row with the same id,
  // so React keeps the same input element and focus stays where the user is typing.
  const [blankId, setBlankId] = useState(newId);
  const blank: KeyValue = { id: blankId, key: "", value: "", enabled: true };
  const display = readOnly ? rows : [...rows, blank];

  const update = (id: string, patch: Partial<KeyValue>) => {
    if (id === blankId) {
      onChange([...rows, { ...blank, ...patch }]);
      setBlankId(newId());
      return;
    }
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };
  const remove = (id: string) => onChange(rows.filter((r) => r.id !== id));

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{label}</span>
        {!readOnly && (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              if (!bulk) setBulkText(toBulk(rows));
              else onChange(fromBulk(bulkText, rows));
              setBulk(!bulk);
            }}
          >
            {bulk ? <ListIcon /> : <TextIcon />}
            {bulk ? "Key-value edit" : "Bulk edit"}
          </Button>
        )}
      </div>
      {bulk ? (
        <Textarea
          aria-label={`${label} (bulk edit)`}
          className="min-h-40 font-mono text-xs"
          value={bulkText}
          onChange={(e) => setBulkText(e.target.value)}
          onBlur={() => onChange(fromBulk(bulkText, rows))}
          placeholder={"key: value\n// disabled-key: value"}
        />
      ) : (
        <div role="table" aria-label={label} className="overflow-hidden rounded-md border text-xs">
          <div
            role="row"
            className="grid grid-cols-[28px_1fr_1fr_28px] border-b bg-muted/40 text-[11px] text-muted-foreground data-[desc=true]:grid-cols-[28px_1fr_1fr_1fr_28px]"
            data-desc={showDescription}
          >
            <span role="columnheader">
              <span className="sr-only">Enabled</span>
            </span>
            <span role="columnheader" className="px-2 py-1">
              {keyPlaceholder}
            </span>
            <span role="columnheader" className="border-l px-2 py-1">
              {valuePlaceholder}
            </span>
            {showDescription && (
              <span role="columnheader" className="border-l px-2 py-1">
                Description
              </span>
            )}
            <span role="columnheader">
              <span className="sr-only">Actions</span>
            </span>
          </div>
          {display.map((row) => {
            const isBlank = row.id === blankId;
            return (
              <div
                role="row"
                key={row.id}
                data-desc={showDescription}
                className={cn(
                  "group grid grid-cols-[28px_1fr_1fr_28px] items-center border-b last:border-b-0 data-[desc=true]:grid-cols-[28px_1fr_1fr_1fr_28px]",
                  !row.enabled && "opacity-50",
                )}
              >
                <span className="flex justify-center">
                  {isBlank ? null : (
                    <Checkbox
                      aria-label={`Enable ${row.key || "row"}`}
                      checked={row.enabled}
                      disabled={readOnly}
                      onCheckedChange={(v) => update(row.id, { enabled: v === true })}
                    />
                  )}
                </span>
                <input
                  aria-label={keyPlaceholder}
                  className={cellInput}
                  value={row.key}
                  readOnly={readOnly}
                  placeholder={keyPlaceholder}
                  onChange={(e) => update(row.id, { key: e.target.value })}
                />
                <input
                  aria-label={valuePlaceholder}
                  className={cn(cellInput, "border-l")}
                  value={row.value}
                  readOnly={readOnly}
                  placeholder={valuePlaceholder}
                  onChange={(e) => update(row.id, { value: e.target.value })}
                />
                {showDescription && (
                  <input
                    aria-label="Description"
                    className={cn(cellInput, "border-l")}
                    value={row.description ?? ""}
                    readOnly={readOnly}
                    placeholder="Description"
                    onChange={(e) => update(row.id, { description: e.target.value })}
                  />
                )}
                {!readOnly && !isBlank ? (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Delete ${row.key || "row"}`}
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => remove(row.id)}
                  >
                    <Trash2Icon />
                  </Button>
                ) : (
                  <span />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
