"use client";

import { Trash2Icon, WandSparklesIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  RAW_LANGUAGES,
  type MultipartField,
  type RawLanguage,
  type RequestBody,
} from "@post-woman/shared";
import { CodeEditor } from "@/components/code-editor/code-editor";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { newId } from "@/lib/id";
import { cn } from "@/lib/utils";
import { MAX_TOTAL_UPLOAD_BYTES } from "../lib/files";
import { prettyJson } from "../lib/response";
import { FilePicker } from "./file-picker";
import { KeyValueEditor, cellInput } from "./key-value-editor";

const MODES: { value: RequestBody["mode"]; label: string }[] = [
  { value: "none", label: "None" },
  { value: "raw", label: "Raw" },
  { value: "urlencoded", label: "x-www-form-urlencoded" },
  { value: "multipart", label: "form-data" },
  { value: "binary", label: "Binary" },
];

const LANG_LABEL: Record<RawLanguage, string> = {
  json: "JSON",
  text: "Text",
  javascript: "JavaScript",
  html: "HTML",
  xml: "XML",
};
const MONACO_LANG: Record<RawLanguage, string> = {
  json: "json",
  text: "plaintext",
  javascript: "javascript",
  html: "html",
  xml: "xml",
};

function switchMode(current: RequestBody, mode: RequestBody["mode"]): RequestBody {
  if (current.mode === mode) return current;
  switch (mode) {
    case "none":
      return { mode };
    case "raw":
      return { mode, language: "json", content: "" };
    case "urlencoded":
      return { mode, fields: [] };
    case "multipart":
      return { mode, fields: [] };
    case "binary":
      return { mode, file: null };
  }
}

function MultipartEditor({
  fields,
  onChange,
}: {
  fields: MultipartField[];
  onChange: (f: MultipartField[]) => void;
}) {
  const [blankId, setBlankId] = useState(newId);
  const blank: MultipartField = {
    id: blankId,
    key: "",
    value: "",
    enabled: true,
    type: "text",
    file: null,
  };
  const rows = [...fields, blank];
  const update = (id: string, patch: Partial<MultipartField>) => {
    if (id === blankId) {
      onChange([...fields, { ...blank, ...patch }]);
      setBlankId(newId());
      return;
    }
    const next = fields.map((f) => (f.id === id ? { ...f, ...patch } : f));
    const total = next.reduce((n, f) => n + (f.type === "file" ? (f.file?.size ?? 0) : 0), 0);
    if (total > MAX_TOTAL_UPLOAD_BYTES) {
      toast.error(`Total upload size is limited to ${MAX_TOTAL_UPLOAD_BYTES / 1024 / 1024} MB`);
      return;
    }
    onChange(next);
  };
  return (
    <div role="table" aria-label="Form data" className="overflow-hidden rounded-md border text-xs">
      <div
        role="row"
        className="grid grid-cols-[1fr_90px_1.4fr_28px] border-b bg-muted/40 text-[11px] text-muted-foreground"
      >
        <span className="px-2 py-1">Key</span>
        <span className="border-l px-2 py-1">Type</span>
        <span className="border-l px-2 py-1">Value</span>
        <span />
      </div>
      {rows.map((f) => {
        const isBlank = f.id === blankId;
        return (
          <div
            role="row"
            key={f.id}
            className={cn(
              "group grid grid-cols-[1fr_90px_1.4fr_28px] items-center border-b last:border-b-0",
              !f.enabled && "opacity-50",
            )}
          >
            <input
              aria-label="Key"
              className={cellInput}
              value={f.key}
              placeholder="Key"
              onChange={(e) => update(f.id, { key: e.target.value })}
            />
            <select
              aria-label="Field type"
              className="h-7 border-l bg-transparent px-1 text-xs outline-none"
              value={f.type}
              onChange={(e) =>
                update(f.id, { type: e.target.value as "text" | "file", value: "", file: null })
              }
            >
              <option value="text">Text</option>
              <option value="file">File</option>
            </select>
            <div className="min-w-0 border-l">
              {f.type === "file" ? (
                <FilePicker
                  label={`File for ${f.key || "field"}`}
                  file={f.file}
                  onChange={(file) => update(f.id, { file })}
                />
              ) : (
                <input
                  aria-label="Value"
                  className={cellInput}
                  value={f.value}
                  placeholder="Value"
                  onChange={(e) => update(f.id, { value: e.target.value })}
                />
              )}
            </div>
            {!isBlank ? (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Delete field"
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                onClick={() => onChange(fields.filter((x) => x.id !== f.id))}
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
  );
}

export function BodyEditor({
  body,
  onChange,
  method,
}: {
  body: RequestBody;
  onChange: (b: RequestBody) => void;
  method: string;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Body type">
        {MODES.map((m) => (
          <Button
            key={m.value}
            role="radio"
            aria-checked={body.mode === m.value}
            variant={body.mode === m.value ? "secondary" : "ghost"}
            size="xs"
            onClick={() => onChange(switchMode(body, m.value))}
          >
            {m.label}
          </Button>
        ))}
        {body.mode === "raw" && (
          <div className="ml-auto flex items-center gap-1">
            {body.language === "json" && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  const pretty = prettyJson(body.content);
                  if (pretty === null) toast.error("Body is not valid JSON");
                  else onChange({ ...body, content: pretty });
                }}
              >
                <WandSparklesIcon /> Beautify
              </Button>
            )}
            <Select
              value={body.language}
              onValueChange={(v) => onChange({ ...body, language: v as RawLanguage })}
            >
              <SelectTrigger size="sm" className="h-6 w-28 text-xs" aria-label="Raw body language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RAW_LANGUAGES.map((l) => (
                  <SelectItem key={l} value={l}>
                    {LANG_LABEL[l]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {(method === "GET" || method === "HEAD") && body.mode !== "none" && (
        <p className="text-[11px] text-warning">
          {method} requests usually have no body. Only a non-empty raw body is sent; many servers
          ignore it.
        </p>
      )}

      {body.mode === "none" && (
        <p className="py-6 text-center text-xs text-muted-foreground">This request has no body.</p>
      )}
      {body.mode === "raw" && (
        <div className="min-h-48 flex-1 overflow-hidden rounded-md border">
          <CodeEditor
            ariaLabel="Request body"
            language={MONACO_LANG[body.language]}
            value={body.content}
            onChange={(content) => onChange({ ...body, content })}
          />
        </div>
      )}
      {body.mode === "urlencoded" && (
        <KeyValueEditor
          label="Form fields"
          rows={body.fields}
          onChange={(fields) => onChange({ ...body, fields })}
        />
      )}
      {body.mode === "multipart" && (
        <MultipartEditor
          fields={body.fields}
          onChange={(fields) => onChange({ ...body, fields })}
        />
      )}
      {body.mode === "binary" && (
        <div className="grid gap-2 rounded-md border p-3">
          <FilePicker
            label="Binary body file"
            file={body.file}
            onChange={(file) => onChange({ ...body, file })}
          />
          <p className="text-[11px] text-muted-foreground">
            The file is sent as the raw request body. Files are kept in memory only and are not
            saved with the request.
          </p>
        </div>
      )}
    </div>
  );
}
