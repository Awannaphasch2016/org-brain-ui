import { CostsShell } from "@/components/costs/costs-shell";

// Client-rendered (see app/(app)/layout.tsx).
export const instant = false;

export default function CostsLayout({ children }: LayoutProps<"/costs">) {
  return <CostsShell>{children}</CostsShell>;
}
