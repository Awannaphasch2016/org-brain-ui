import { DecisionsPage } from "@/components/decisions/decisions-page";

export default function Page() {
  return <DecisionsPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
