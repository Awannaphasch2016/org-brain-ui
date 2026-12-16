"use client";

import { useBrand } from "./brand-provider";

/**
 * The brand's mark: its logo and name, or its name alone, set in the conversation typeface.
 * `compact`: the name hides below md (phone widths, #69) when there is a logo to keep.
 */
export function Logo({ compact = false }: { compact?: boolean }) {
  const { mark } = useBrand();
  if (!mark.logo) return <span className="font-heading text-lg font-medium tracking-tight">{mark.name}</span>;
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      {/* eslint-disable-next-line @next/next/no-img-element -- a 28px brand file; next/image adds nothing here */}
      <img src={mark.logo} alt="" aria-hidden width={28} height={28} className="size-7 rounded-md" />
      <span className={compact ? "hidden md:inline" : undefined}>{mark.name}</span>
    </span>
  );
}
