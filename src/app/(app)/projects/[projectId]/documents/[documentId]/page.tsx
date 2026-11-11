import { Suspense } from "react";
import { DocumentPage } from "@/components/documents/document-page";

export default async function Page({ params }: PageProps<"/projects/[projectId]/documents/[documentId]">) {
  const { documentId } = await params;
  return (
    <Suspense>
      <DocumentPage documentId={decodeURIComponent(documentId)} />
    </Suspense>
  );
}

// Client-rendered after mount; see app/(app)/layout.tsx.
export const instant = false;
