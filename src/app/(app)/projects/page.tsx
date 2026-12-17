import { HomePage } from "@/components/home/home-page";

export default function Page() {
  return <HomePage briefing={false} />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
