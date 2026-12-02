"use client";

import type { editor } from "monaco-editor";
import { useState } from "react";
import { CodeEditor } from "@/components/code-editor/code-editor";

const PRE_SNIPPETS = [
  { label: "Set environment variable", code: 'pw.environment.set("token", "value");' },
  {
    label: "Set local variable",
    code: 'pw.variables.set("requestId", crypto.randomUUID?.() ?? String(Date.now()));',
  },
  {
    label: "Add header",
    code: 'pw.request.headers.set("X-Request-Time", new Date().toISOString());',
  },
  { label: "Read variable", code: 'const base = pw.variables.get("base_url");' },
  { label: "Log", code: 'console.log("url:", pw.request.url);' },
];

const TEST_SNIPPETS = [
  {
    label: "Status is 200",
    code: 'test("Status code is 200", () => {\n  expect(response.status).toBe(200);\n});',
  },
  {
    label: "JSON value",
    code: 'test("Body has id", () => {\n  expect(response.json().id).toBeDefined();\n});',
  },
  {
    label: "Header present",
    code: 'test("Content-Type is JSON", () => {\n  expect(response.headers.get("content-type")).toContain("application/json");\n});',
  },
  {
    label: "Response time",
    code: 'test("Responds within 500 ms", () => {\n  expect(response.responseTime).toBeLessThan(500);\n});',
  },
  {
    label: "Save value to environment",
    code: 'pw.environment.set("token", response.json().token);',
  },
];

/** Monaco JavaScript editor for pre-request or test scripts, with insertable snippets. */
export function ScriptEditor({
  kind,
  value,
  onChange,
  readOnly,
}: {
  kind: "pre" | "test";
  value: string;
  onChange: (v: string) => void;
  readOnly?: boolean;
}) {
  const [ed, setEd] = useState<editor.IStandaloneCodeEditor | null>(null);
  const snippets = kind === "pre" ? PRE_SNIPPETS : TEST_SNIPPETS;
  const insert = (code: string) => {
    if (!ed) {
      onChange(value ? `${value}\n\n${code}` : code);
      return;
    }
    const pos = ed.getPosition();
    const model = ed.getModel();
    if (!pos || !model) return;
    const prefix = model.getValueLength() > 0 ? "\n" : "";
    ed.executeEdits("snippet", [
      {
        range: {
          startLineNumber: pos.lineNumber,
          startColumn: model.getLineMaxColumn(pos.lineNumber),
          endLineNumber: pos.lineNumber,
          endColumn: model.getLineMaxColumn(pos.lineNumber),
        },
        text: `${prefix}${code}\n`,
      },
    ]);
    ed.focus();
  };
  return (
    <div className="flex h-full min-h-56 gap-3">
      <div className="min-w-0 flex-1 overflow-hidden rounded-md border">
        <CodeEditor
          ariaLabel={kind === "pre" ? "Pre-request script" : "Test script"}
          language="javascript"
          value={value}
          readOnly={readOnly}
          onChange={onChange}
          onMount={(instance) => setEd(instance)}
        />
      </div>
      <aside className="hidden w-52 shrink-0 flex-col gap-1 text-xs lg:flex" aria-label="Snippets">
        <p className="text-muted-foreground">
          {kind === "pre" ? "Runs before the request is sent." : "Runs after the response arrives."}{" "}
          Sandboxed, 3 s limit.
        </p>
        <p className="mt-1 font-medium">Snippets</p>
        {snippets.map((s) => (
          <button
            key={s.label}
            type="button"
            disabled={readOnly}
            className="rounded px-1.5 py-1 text-left text-primary hover:bg-accent disabled:opacity-50"
            onClick={() => insert(s.code)}
          >
            {s.label}
          </button>
        ))}
      </aside>
    </div>
  );
}
