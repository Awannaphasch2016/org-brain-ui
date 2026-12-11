/** `compact`: the wordmark hides below md (phone widths, #69); the mark stays. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <span aria-hidden className="flex size-7 items-center justify-center rounded-md bg-primary text-[13px] font-bold text-primary-foreground">
        W+
      </span>
      <span className={compact ? "hidden md:inline" : undefined}>WeWebPlus</span>
    </span>
  );
}
