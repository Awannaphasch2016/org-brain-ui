import { CreateProjectWizard } from "@/components/create/create-project-wizard";

export default function Page() {
  return <CreateProjectWizard />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
