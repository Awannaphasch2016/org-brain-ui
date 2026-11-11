import { Suspense } from "react";
import { StageWorkspace } from "@/components/workspace/stage-workspace";

export default async function StagePage({ params }: PageProps<"/projects/[projectId]/stages/[stage]">) {
  const { stage } = await params;
  return (
    <Suspense>
      <StageWorkspace stage={stage} />
    </Suspense>
  );
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
