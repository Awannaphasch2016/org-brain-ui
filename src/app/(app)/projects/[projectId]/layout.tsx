import { ProjectShell } from "@/components/project/project-shell";

// Client-rendered workspace (see app/(app)/layout.tsx).
export const instant = false;

export default async function ProjectLayout({ children, params }: LayoutProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  return <ProjectShell projectId={decodeURIComponent(projectId)}>{children}</ProjectShell>;
}
