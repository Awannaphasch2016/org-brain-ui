import { GoalsPage } from "@/components/goals/goals-page";

export default function Page() {
  return <GoalsPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
