import { SpendPage } from "@/components/spend/spend-page";

export default function Page() {
  return <SpendPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
