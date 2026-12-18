import { MembersPage } from "@/components/members/members-page";

export default function Page() {
  return <MembersPage />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
