import { Suspense } from "react";
import { SettingsPage } from "@/components/settings/settings-page";

export default function Page() {
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  );
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
