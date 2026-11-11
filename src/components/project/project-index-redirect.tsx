"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useProject } from "@/components/project/project-context";
import { LoadingState } from "@/components/common/states";

/** /projects/:id opens the project's current stage. */
export function ProjectIndexRedirect() {
  const { project } = useProject();
  const router = useRouter();
  useEffect(() => {
    router.replace(`/projects/${project.id}/stages/${project.currentStage}`);
  }, [project.id, project.currentStage, router]);
  return <LoadingState />;
}
