"use client";

import type { ReactNode } from "react";
import { ProjectSidebar } from "./project-sidebar";
import { ProjectProvider } from "./project-context";

export function ProjectShell({ projectId, children }: { projectId: string; children: ReactNode }) {
  return (
    <>
      <ProjectSidebar activeProjectId={projectId} />
      <div className="flex min-w-0 flex-1 flex-col">
        <ProjectProvider key={projectId} projectId={projectId}>
          {children}
        </ProjectProvider>
      </div>
    </>
  );
}
