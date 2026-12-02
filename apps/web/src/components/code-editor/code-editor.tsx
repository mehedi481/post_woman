"use client";

import Editor, { loader, type OnMount } from "@monaco-editor/react";
import { useTheme } from "next-themes";
import { Skeleton } from "@/components/ui/skeleton";

// Self-hosted Monaco (copied to /public/monaco by scripts/copy-monaco.mjs); never a CDN.
loader.config({ paths: { vs: "/monaco/vs" } });

let themesDefined = false;
const defineThemes: OnMount = (_editor, monaco) => {
  if (themesDefined) return;
  themesDefined = true;
  monaco.editor.defineTheme("pw-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#14171c",
      "editor.lineHighlightBackground": "#1c2027",
      "editorGutter.background": "#14171c",
      "editorLineNumber.foreground": "#4b5260",
    },
  });
  monaco.editor.defineTheme("pw-light", {
    base: "vs",
    inherit: true,
    rules: [],
    colors: { "editor.background": "#fcfcfd", "editorGutter.background": "#fcfcfd" },
  });
};

export interface CodeEditorProps {
  value: string;
  onChange?: (value: string) => void;
  language: string;
  readOnly?: boolean;
  ariaLabel: string;
  height?: string | number;
  onMount?: OnMount;
  lineNumbers?: boolean;
}

export function CodeEditor({
  value,
  onChange,
  language,
  readOnly,
  ariaLabel,
  height = "100%",
  onMount,
  lineNumbers = true,
}: CodeEditorProps) {
  const { resolvedTheme } = useTheme();
  return (
    <Editor
      height={height}
      language={language}
      value={value}
      theme={resolvedTheme === "light" ? "pw-light" : "pw-dark"}
      onChange={(v) => onChange?.(v ?? "")}
      beforeMount={(monaco) => defineThemes(undefined as never, monaco)}
      onMount={onMount}
      loading={<Skeleton className="m-2 h-24 w-[calc(100%-1rem)]" />}
      options={{
        readOnly,
        ariaLabel,
        minimap: { enabled: false },
        fontSize: 12.5,
        fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
        lineNumbers: lineNumbers ? "on" : "off",
        scrollBeyondLastLine: false,
        wordWrap: "on",
        tabSize: 2,
        automaticLayout: true,
        renderLineHighlight: readOnly ? "none" : "line",
        folding: true,
        padding: { top: 8, bottom: 8 },
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
        fixedOverflowWidgets: true,
      }}
    />
  );
}
