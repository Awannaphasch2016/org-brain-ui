import { InfrastructureCosts } from "@/components/costs/infrastructure";

export default function Page() {
  return <InfrastructureCosts />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
