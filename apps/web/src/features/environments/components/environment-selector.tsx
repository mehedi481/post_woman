"use client";

import { SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEnvironments } from "@/features/collections/lib/api";
import { useTabs } from "@/features/requests/store/tabs-context";

const NONE = "__none__";

export function EnvironmentSelector({ workspaceId }: { workspaceId: string }) {
  const { data } = useEnvironments(workspaceId);
  const active = useTabs((s) => s.activeEnvironmentId);
  const setActive = useTabs((s) => s.setActiveEnvironment);
  const hydrated = useTabs((s) => s.hydrated);
  const options = (data ?? []).filter((e) => e.kind === "STANDARD");

  // Drop a stale selection (environment deleted elsewhere).
  useEffect(() => {
    if (hydrated && data && active && !options.some((e) => e.id === active)) setActive(null);
  }, [hydrated, data, active, options, setActive]);

  return (
    <div className="flex items-center gap-1">
      <Select value={active ?? NONE} onValueChange={(v) => setActive(v === NONE ? null : v)}>
        <SelectTrigger
          size="sm"
          aria-label="Active environment"
          className="h-7 min-w-0 flex-1 text-xs"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No environment</SelectItem>
          {options.map((e) => (
            <SelectItem key={e.id} value={e.id}>
              {e.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button asChild variant="ghost" size="icon-sm" aria-label="Manage environments">
        <Link href={`/w/${workspaceId}/environments`}>
          <SettingsIcon />
        </Link>
      </Button>
    </div>
  );
}
