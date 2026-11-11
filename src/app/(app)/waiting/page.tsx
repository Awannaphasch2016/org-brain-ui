import { WaitingPage } from "@/components/waiting/waiting-page";

export default function Page() {
  return <WaitingPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
