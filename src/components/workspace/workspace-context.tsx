"use client";

import { createContext, useContext } from "react";
import type { ComponentRef, StageKey, WorkspaceTab } from "@/domain/types";

/** Coordinates the conversation (center) and contextual workspace (right). */
export interface WorkspaceController {
  projectId: string;
  stage: StageKey;
  /** True when viewing a completed stage or a read-only project. */
  historical: boolean;
  activeTab: WorkspaceTab | null;
  setTab: (tab: WorkspaceTab) => void;
  /** Stage 4 preview selection and composer attachments. */
  selection: ComponentRef[];
  setSelection: (refs: ComponentRef[]) => void;
  attached: ComponentRef[];
  setAttached: (refs: ComponentRef[]) => void;
  /** Open the preview at a screen and highlight a component. */
  focusPreview: (screenId: string, componentId?: string) => void;
  previewFocus: { screenId: string; componentId?: string; nonce: number } | null;
  /** Open a document or input in the full-width viewer, remembering this view. */
  documentHref: (documentId: string) => string;
  inputHref: (nodeId: string) => string;
  codeFocus: string | null;
  focusCode: (path: string) => void;
}

export const WorkspaceContext = createContext<WorkspaceController | null>(null);

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside StageWorkspace");
  return ctx;
}
