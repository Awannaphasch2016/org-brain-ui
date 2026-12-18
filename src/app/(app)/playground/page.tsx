import { PlaygroundPage } from "@/components/playground/playground-page";

export default function Page() {
  return <PlaygroundPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
