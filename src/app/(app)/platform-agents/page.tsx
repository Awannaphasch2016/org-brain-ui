import { PlatformAgentsPage } from "@/components/platform-agents/platform-agents-page";

export default function Page() {
  return <PlatformAgentsPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
