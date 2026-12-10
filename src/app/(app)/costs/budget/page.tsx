import { BudgetSimulator } from "@/components/costs/budget";

export default function Page() {
  return <BudgetSimulator />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
