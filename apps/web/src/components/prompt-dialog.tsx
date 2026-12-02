"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface PromptOptions {
  title: string;
  label: string;
  initial?: string;
  confirmLabel?: string;
  onSubmit: (value: string) => Promise<void> | void;
}

/** Single text field dialog used for create/rename actions. */
export function PromptDialog({
  options,
  onClose,
}: {
  options: PromptOptions | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={options !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        {options && (
          <PromptForm
            key={`${options.title}:${options.initial ?? ""}`}
            options={options}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PromptForm({ options, onClose }: { options: PromptOptions; onClose: () => void }) {
  const [value, setValue] = useState(options.initial ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{options.title}</DialogTitle>
      </DialogHeader>
      <form
        id="prompt-dialog"
        className="grid gap-1.5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!value.trim()) return;
          setBusy(true);
          try {
            await options.onSubmit(value.trim());
            onClose();
          } finally {
            setBusy(false);
          }
        }}
      >
        <Label htmlFor="prompt-value">{options.label}</Label>
        <Input
          id="prompt-value"
          autoFocus
          value={value}
          maxLength={200}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
      </form>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" form="prompt-dialog" disabled={busy || !value.trim()}>
          {options.confirmLabel ?? "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}
