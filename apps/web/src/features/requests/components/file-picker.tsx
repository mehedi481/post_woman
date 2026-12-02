"use client";

import { PaperclipIcon, XIcon } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatBytes } from "../lib/response";
import { readPickedFile, type PickedFile } from "../lib/files";

export function FilePicker({
  file,
  onChange,
  label,
}: {
  file: { name: string; size: number; base64?: string } | null | undefined;
  onChange: (file: PickedFile | null) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex min-w-0 items-center gap-1.5 px-1">
      <input
        ref={ref}
        type="file"
        className="sr-only"
        aria-label={label}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            onChange(await readPickedFile(f));
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Could not read file");
          }
        }}
      />
      {file ? (
        <>
          <span className="min-w-0 truncate font-mono text-xs" title={file.name}>
            {file.name}
          </span>
          <span className="shrink-0 text-[11px] text-muted-foreground">
            {formatBytes(file.size)}
          </span>
          {!file.base64 && (
            <span className="shrink-0 text-[11px] text-warning">reselect to send</span>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Remove ${file.name}`}
            onClick={() => onChange(null)}
          >
            <XIcon />
          </Button>
        </>
      ) : (
        <Button variant="outline" size="xs" onClick={() => ref.current?.click()}>
          <PaperclipIcon /> Select file
        </Button>
      )}
    </div>
  );
}
