import { Suspense } from "react";
import { InputFilePage } from "@/components/documents/input-file-page";

export default async function Page({ params }: PageProps<"/projects/[projectId]/inputs/[nodeId]">) {
  const { nodeId } = await params;
  return (
    <Suspense>
      <InputFilePage nodeId={decodeURIComponent(nodeId)} />
    </Suspense>
  );
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
