import type { User } from "@/domain/types";
import { cn } from "@/lib/utils";

const PALETTE = [
  "bg-blue-100 text-blue-800",
  "bg-emerald-100 text-emerald-800",
  "bg-amber-100 text-amber-900",
  "bg-violet-100 text-violet-800",
  "bg-rose-100 text-rose-800",
];

export function UserAvatar({ user, size = "sm", className }: { user?: User; size?: "xs" | "sm" | "md"; className?: string }) {
  const idx = user ? [...user.id].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length : 0;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-2 ring-background",
        size === "xs" && "size-5 text-[9px]",
        size === "sm" && "size-7 text-[11px]",
        size === "md" && "size-9 text-xs",
        PALETTE[idx],
        className,
      )}
    >
      {user?.initials ?? "?"}
    </span>
  );
}
