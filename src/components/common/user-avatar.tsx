import type { User } from "@/domain/types";
import { cn } from "@/lib/utils";

// Brand roles only: an avatar's colour tells people apart and means nothing, so it uses no status colour.
const PALETTE = ["bg-accent text-accent-foreground", "bg-muted text-foreground", "bg-primary text-primary-foreground"];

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
