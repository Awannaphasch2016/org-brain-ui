import { DelegatesPage } from "@/components/delegates/delegates-page";

export default function Page() {
  return <DelegatesPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
