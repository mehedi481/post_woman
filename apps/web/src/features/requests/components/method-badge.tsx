import type { HttpMethod } from "@post-woman/shared";
import { cn } from "@/lib/utils";

const COLORS: Record<HttpMethod, string> = {
  GET: "text-method-get",
  POST: "text-method-post",
  PUT: "text-method-put",
  PATCH: "text-method-patch",
  DELETE: "text-method-delete",
  HEAD: "text-method-other",
  OPTIONS: "text-method-other",
};

export function methodColor(method: HttpMethod): string {
  return COLORS[method];
}

export function MethodBadge({ method, className }: { method: HttpMethod; className?: string }) {
  const label = method === "DELETE" ? "DEL" : method === "OPTIONS" ? "OPT" : method;
  return (
    <span
      className={cn(
        "inline-block w-9 shrink-0 font-mono text-[10px] font-semibold",
        COLORS[method],
        className,
      )}
    >
      {label}
    </span>
  );
}
