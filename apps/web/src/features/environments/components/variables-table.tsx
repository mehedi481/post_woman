"use client";

import { EyeIcon, EyeOffIcon, LockIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { VariableInput, VariableView } from "@post-woman/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cellInput } from "@/features/requests/components/key-value-editor";
import { newId } from "@/lib/id";
import { cn } from "@/lib/utils";

export interface VariableRow {
  rowId: string;
  id?: string;
  key: string;
  initialValue: string;
  currentValue: string;
  isSecret: boolean;
  enabled: boolean;
  description: string;
  redacted: boolean;
}

export function toRows(vars: VariableView[]): VariableRow[] {
  return vars.map((v) => ({
    rowId: v.id,
    id: v.id,
    key: v.key,
    initialValue: v.initialValue ?? "",
    currentValue: v.currentValue ?? "",
    isSecret: v.isSecret,
    enabled: v.enabled,
    description: v.description ?? "",
    redacted: v.redacted,
  }));
}

export function toInputs(rows: VariableRow[]): VariableInput[] {
  return rows
    .filter((r) => r.key.trim() !== "")
    .map((r) => ({
      ...(r.id ? { id: r.id } : {}),
      key: r.key.trim(),
      // Redacted secrets: null keeps the stored value (the user never saw it).
      initialValue: r.redacted ? null : r.initialValue,
      currentValue: r.currentValue === "" ? null : r.currentValue,
      isSecret: r.isSecret,
      enabled: r.enabled,
      ...(r.description ? { description: r.description } : {}),
    }));
}

function ValueCell({
  value,
  secret,
  readOnly,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  secret: boolean;
  readOnly?: boolean;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex min-w-0 items-center border-l">
      <input
        aria-label={label}
        className={cellInput}
        type={secret && !shown ? "password" : "text"}
        value={value}
        readOnly={readOnly}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
      />
      {secret && !readOnly && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={shown ? `Hide ${label}` : `Show ${label}`}
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOffIcon /> : <EyeIcon />}
        </Button>
      )}
    </div>
  );
}

/**
 * Editable variables table. `canEditShared` controls the shared columns (name, initial
 * value, secret flag); everyone can set their own current values.
 */
export function VariablesTable({
  rows,
  onChange,
  canEditShared,
  label,
}: {
  rows: VariableRow[];
  onChange: (rows: VariableRow[]) => void;
  canEditShared: boolean;
  label: string;
}) {
  const [blankId, setBlankId] = useState(newId);
  const blank: VariableRow = {
    rowId: blankId,
    key: "",
    initialValue: "",
    currentValue: "",
    isSecret: false,
    enabled: true,
    description: "",
    redacted: false,
  };
  const display = canEditShared ? [...rows, blank] : rows;
  const update = (rowId: string, patch: Partial<VariableRow>) => {
    if (rowId === blankId) {
      onChange([...rows, { ...blank, ...patch }]);
      setBlankId(newId());
      return;
    }
    onChange(rows.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  return (
    <div role="table" aria-label={label} className="overflow-hidden rounded-md border text-xs">
      <div
        role="row"
        className="grid grid-cols-[28px_minmax(120px,1fr)_minmax(140px,1.4fr)_minmax(140px,1.4fr)_64px_28px] border-b bg-muted/40 text-[11px] text-muted-foreground"
      >
        <span role="columnheader">
          <span className="sr-only">Enabled</span>
        </span>
        <span role="columnheader" className="px-2 py-1">
          Variable
        </span>
        <span role="columnheader" className="border-l px-2 py-1">
          Initial value (shared)
        </span>
        <span role="columnheader" className="border-l px-2 py-1">
          Current value (only you)
        </span>
        <span role="columnheader" className="border-l px-2 py-1">
          Secret
        </span>
        <span role="columnheader">
          <span className="sr-only">Actions</span>
        </span>
      </div>
      {display.map((r) => {
        const isBlank = r.rowId === blankId;
        return (
          <div
            role="row"
            key={r.rowId}
            className={cn(
              "group grid grid-cols-[28px_minmax(120px,1fr)_minmax(140px,1.4fr)_minmax(140px,1.4fr)_64px_28px] items-center border-b last:border-b-0",
              !r.enabled && !isBlank && "opacity-50",
            )}
          >
            <span className="flex justify-center">
              {!isBlank && (
                <Checkbox
                  aria-label={`Enable ${r.key}`}
                  checked={r.enabled}
                  disabled={!canEditShared}
                  onCheckedChange={(v) => update(r.rowId, { enabled: v === true })}
                />
              )}
            </span>
            <input
              aria-label="Variable name"
              className={cellInput}
              value={r.key}
              placeholder="Add variable"
              readOnly={!canEditShared}
              onChange={(e) => update(r.rowId, { key: e.target.value })}
            />
            {r.redacted ? (
              <span
                className="flex h-7 items-center gap-1 border-l px-2 text-muted-foreground"
                title="Hidden: you don't have access to secret values"
              >
                <LockIcon className="size-3" /> hidden
              </span>
            ) : (
              <ValueCell
                label={`Initial value of ${r.key || "new variable"}`}
                value={r.initialValue}
                secret={r.isSecret}
                readOnly={!canEditShared}
                onChange={(v) => update(r.rowId, { initialValue: v })}
              />
            )}
            <ValueCell
              label={`Current value of ${r.key || "new variable"}`}
              value={r.currentValue}
              secret={r.isSecret}
              readOnly={isBlank}
              placeholder={isBlank ? "" : "uses initial value"}
              onChange={(v) => update(r.rowId, { currentValue: v })}
            />
            <span className="flex h-7 items-center justify-center border-l">
              {!isBlank && (
                <Checkbox
                  aria-label={`Mark ${r.key} as secret`}
                  checked={r.isSecret}
                  disabled={!canEditShared || r.redacted}
                  onCheckedChange={(v) => update(r.rowId, { isSecret: v === true })}
                />
              )}
            </span>
            {canEditShared && !isBlank ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Delete ${r.key}`}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                onClick={() => onChange(rows.filter((x) => x.rowId !== r.rowId))}
              >
                <Trash2Icon />
              </Button>
            ) : (
              <span />
            )}
          </div>
        );
      })}
      {display.length === 0 && <p className="px-2 py-2 text-muted-foreground">No variables.</p>}
    </div>
  );
}
