import { ProjectIndexRedirect } from "@/components/project/project-index-redirect";

export default function ProjectIndexPage() {
  return <ProjectIndexRedirect />;
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
