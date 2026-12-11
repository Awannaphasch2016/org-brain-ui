"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import type { Capability, Project, ProjectAccess, StageView } from "@/domain/types";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { ErrorState, LoadingState } from "@/components/common/states";

interface ProjectContextValue {
  project: Project;
  access: ProjectAccess;
  stages: StageView[];
  can: (capability: Capability) => boolean;
  readOnly: boolean;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ projectId, children }: { projectId: string; children: ReactNode }) {
  const services = useServices();
  const { data, error, reload } = useProjectLive(
    projectId,
    async () => {
      const [project, access, stages] = await Promise.all([
        services.projects.get(projectId),
        services.membership.getAccess(projectId),
        services.stages.list(projectId),
      ]);
      return { project, access, stages };
    },
    [],
    ["project.updated", "stage.updated", "review.updated", "question.updated"],
  );

  useEffect(() => {
    services.projects.recordAccess(projectId).catch(() => undefined);
  }, [projectId, services]);

  if (error && !data) return <ErrorState error={error} onRetry={reload} className="flex-1" />;
  if (!data || data.project.id !== projectId) return <LoadingState className="flex-1" />;

  const value: ProjectContextValue = {
    ...data,
    can: (c) => data.access.capabilities.includes(c),
    readOnly: ["completed", "cancelled", "rejected"].includes(data.project.status),
  };
  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject() {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error("useProject must be used inside ProjectProvider");
  return ctx;
}
