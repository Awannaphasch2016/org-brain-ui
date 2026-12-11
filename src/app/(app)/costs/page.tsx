import { CostOverview } from "@/components/costs/overview";

export default function Page() {
  return <CostOverview />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
