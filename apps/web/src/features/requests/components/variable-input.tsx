"use client";

import { useCallback, useLayoutEffect, useRef, type InputHTMLAttributes } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { VariableInfo } from "../lib/use-variable-values";

type Segment = { text: string; start: number; end: number; variable: string | null };

/** Splits text into plain runs and `{{variable}}` tokens (same syntax the server resolves). */
export function segmentVariables(text: string): Segment[] {
  const out: Segment[] = [];
  const re = /\{\{\s*([^{}\s]+?)\s*\}\}/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index;
    if (i > last) out.push({ text: text.slice(last, i), start: last, end: i, variable: null });
    out.push({ text: m[0], start: i, end: i + m[0].length, variable: m[1]! });
    last = i + m[0].length;
  }
  if (last < text.length)
    out.push({ text: text.slice(last), start: last, end: text.length, variable: null });
  return out;
}

function VariableHint({
  name,
  info,
  environmentName,
}: {
  name: string;
  info: VariableInfo | null;
  environmentName: string | null;
}) {
  if (!info) {
    return (
      <div className="grid max-w-xs gap-1">
        <span className="font-mono font-semibold">{`{{${name}}}`}</span>
        <span className="text-destructive">Not defined</span>
        <span className="opacity-80">
          {environmentName
            ? `Not found in "${environmentName}", the collection, or Globals. It will be sent as literal text.`
            : "No environment is selected, and it isn't a collection or global variable. Select an environment in the sidebar."}
        </span>
      </div>
    );
  }
  let value: React.ReactNode;
  if (info.scope === "Dynamic")
    value = <span className="opacity-80">{info.description} — generated each time you send</span>;
  else if (info.hidden)
    value = <span className="opacity-80">Hidden — you don&apos;t have access to this secret</span>;
  else if (info.secret)
    value = (
      <span className="font-mono">
        •••••••• <span className="opacity-70">(secret)</span>
      </span>
    );
  else if (info.value === "" || info.value === null)
    value = <span className="opacity-70">(empty)</span>;
  else
    value = (
      <span className="font-mono break-all">
        {info.value.length > 300 ? `${info.value.slice(0, 300)}…` : info.value}
      </span>
    );
  return (
    <div className="grid max-w-sm gap-1">
      <span className="font-mono font-semibold">{`{{${name}}}`}</span>
      {value}
      <span className="opacity-70">
        {info.scope === "Dynamic" ? "Dynamic variable" : `${info.scope} · ${info.source}`}
        {info.fromCurrentValue ? " · your current value" : ""}
      </span>
    </div>
  );
}

export interface VariableInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange"
> {
  value: string;
  onValueChange: (v: string) => void;
  lookup: (name: string) => VariableInfo | null;
  environmentName: string | null;
}

/**
 * Single-line input that highlights `{{variables}}` and shows their resolved value on hover.
 * Typing, caret, selection and clipboard stay native: the highlighted layer sits above a real
 * <input> whose own text is transparent, and only variable tokens receive pointer events.
 */
export function VariableInput({
  value,
  onValueChange,
  lookup,
  environmentName,
  className,
  ...inputProps
}: VariableInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  const syncScroll = useCallback(() => {
    if (inputRef.current && innerRef.current) {
      innerRef.current.style.transform = `translateX(${-inputRef.current.scrollLeft}px)`;
    }
  }, []);
  useLayoutEffect(syncScroll, [value, syncScroll]);

  const segments = segmentVariables(value);
  const text = "h-8 px-3 font-mono text-[13px]";

  return (
    <div className="relative min-w-0 flex-1">
      <input
        {...inputProps}
        ref={inputRef}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onScroll={syncScroll}
        onKeyUp={syncScroll}
        onSelect={syncScroll}
        onMouseUp={syncScroll}
        className={cn(
          text,
          "w-full bg-transparent text-transparent caret-foreground outline-none selection:bg-primary/30 placeholder:text-muted-foreground/60",
          className,
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          text,
          "pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre",
        )}
      >
        <div ref={innerRef} className="whitespace-pre">
          {segments.map((s) => {
            if (!s.variable)
              return (
                <span key={s.start} className="text-foreground">
                  {s.text}
                </span>
              );
            const info = lookup(s.variable);
            const tone = !info
              ? "bg-destructive/15 text-destructive"
              : info.scope === "Dynamic"
                ? "bg-method-patch/15 text-method-patch"
                : "bg-primary/15 text-primary";
            return (
              <Tooltip key={s.start} disableHoverableContent>
                <TooltipTrigger asChild>
                  <span
                    data-variable={s.variable}
                    data-resolved={info ? "true" : "false"}
                    className={cn("pointer-events-auto cursor-text rounded-[3px]", tone)}
                    onMouseDown={(e) => {
                      // Clicking a token still places the caret in the input.
                      e.preventDefault();
                      const input = inputRef.current;
                      if (!input) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = e.clientX - rect.left < rect.width / 2 ? s.start : s.end;
                      input.focus();
                      input.setSelectionRange(pos, pos);
                    }}
                  >
                    {s.text}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="start" className="text-xs">
                  <VariableHint name={s.variable} info={info} environmentName={environmentName} />
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </div>
    </div>
  );
}
