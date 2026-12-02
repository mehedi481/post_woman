import { cn } from "@/lib/utils";

/** POST_WOMAN wordmark: a bracketed signal glyph followed by the name in mono caps. */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 select-none", className)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 shrink-0 text-primary">
        <path
          d="M7 4H4v16h3M17 4h3v16h-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M8 12h3l1.5-3 2 6 1.5-3H16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {!compact && (
        <span className="font-mono text-[13px] font-semibold tracking-[0.08em]">POST_WOMAN</span>
      )}
    </span>
  );
}
