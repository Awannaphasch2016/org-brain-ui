import { ExecutionAnalysis } from "@/components/costs/execution";

export default function Page() {
  return <ExecutionAnalysis />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
