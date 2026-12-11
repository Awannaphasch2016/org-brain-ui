"use client";

import { cn } from "@/lib/utils";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, History, Lock, XCircle } from "lucide-react";
import { STAGE_KEYS, type StageKey, type WorkspaceTab } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useProject } from "@/components/project/project-context";
import { ProjectHeader } from "@/components/project/project-header";
import { EmptyState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { ConversationPanel } from "@/components/conversation/conversation-panel";
import { WorkspacePanel } from "./workspace-panel";
import { WorkspaceContext, type WorkspaceController } from "./workspace-context";

export function StageWorkspace({ stage }: { stage: string }) {
  const { t } = useI18n();
  const { project, stages, readOnly } = useProject();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [previewFocus, setPreviewFocus] = useState<WorkspaceController["previewFocus"]>(null);
  const [codeFocus, setCodeFocus] = useState<string | null>(null);
  const [fullWidth, setFullWidth] = useState(false);
  // #72: which pane a phone shows. Opening a workspace tab from the conversation shows the workspace.
  const [phonePane, setPhonePane] = useState<"conversation" | "workspace">("conversation");

  const stageKey = (STAGE_KEYS as readonly string[]).includes(stage) ? (stage as StageKey) : null;
  const view = stages.find((s) => s.key === stageKey);
  const requestedTab = searchParams.get("tab") as WorkspaceTab | null;
  const activeTab = view ? (requestedTab && view.tabs.includes(requestedTab) ? requestedTab : view.tabs[0] ?? null) : null;

  const setTab = useCallback(
    (tab: WorkspaceTab) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", tab);
      setPhonePane("workspace");
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const here = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  const controller = useMemo<WorkspaceController | null>(
    () =>
      stageKey && view
        ? {
            projectId: project.id,
            stage: stageKey,
            historical: view.status === "completed" || readOnly,
            activeTab,
            setTab,
            previewFocus,
            focusPreview: (screenId, componentId) => {
              if (view.tabs.includes("preview")) setTab("preview");
              setPreviewFocus({ screenId, componentId, nonce: Date.now() });
            },
            documentHref: (id) => `/projects/${project.id}/documents/${encodeURIComponent(id)}?from=${encodeURIComponent(here)}`,
            inputHref: (id) => `/projects/${project.id}/inputs/${encodeURIComponent(id)}?from=${encodeURIComponent(here)}`,
            codeFocus,
            focusCode: (path) => {
              setCodeFocus(path);
              if (view.tabs.includes("code")) setTab("code");
            },
          }
        : null,
    [stageKey, view, project.id, readOnly, activeTab, setTab, previewFocus, here, codeFocus],
  );

  if (!stageKey || !view || !controller) {
    return (
      <>
        <ProjectHeader />
        <EmptyState icon={Lock} title={t("common.notFound")} className="flex-1" />
      </>
    );
  }

  if (view.status === "locked") {
    return (
      <>
        <ProjectHeader viewing={stageKey} />
        <main id="main" tabIndex={-1} className="flex flex-1 items-center justify-center bg-surface outline-none">
          <EmptyState
            icon={Lock}
            title={t("workspace.lockedStage")}
            action={
              <Button asChild>
                <Link href={`/projects/${project.id}/stages/${project.currentStage}`}>{t("workspace.goToCurrent")}</Link>
              </Button>
            }
          />
        </main>
      </>
    );
  }

  const banner =
    project.status === "cancelled"
      ? { Icon: XCircle, text: t("workspace.cancelledBanner"), cls: "bg-muted text-muted-foreground" }
      : project.status === "rejected"
        ? { Icon: XCircle, text: t("workspace.rejectedBanner"), cls: "bg-danger-soft text-destructive" }
        : project.status === "failed"
          ? { Icon: AlertTriangle, text: t("workspace.failedBanner"), cls: "bg-danger-soft text-destructive" }
          : project.status === "completed"
            ? { Icon: CheckCircle2, text: t("workspace.completedBanner"), detail: t("workspace.nothingWaiting"), cls: "bg-success-soft text-success" }
            : view.status === "completed"
              ? { Icon: History, text: t("workspace.historyBanner"), cls: "bg-info-soft text-accent-foreground", current: true }
              : null;

  return (
    <WorkspaceContext.Provider value={controller}>
      <ProjectHeader viewing={stageKey} />
      {banner && (
        <div role="status" className={`flex shrink-0 items-center gap-2 border-b px-5 py-2 text-sm ${banner.cls}`}>
          <banner.Icon className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">
            {banner.text}
            {/* D10: in place of Slack's /help after completion. */}
            {"detail" in banner && <span className="block font-medium">{banner.detail}</span>}
          </span>
          {"current" in banner && banner.current && (
            <Link href={`/projects/${project.id}/stages/${project.currentStage}`} className="font-medium underline underline-offset-2">
              {t("workspace.goToCurrent")}
            </Link>
          )}
        </div>
      )}
      {/* #72: below 768 px the conversation and the workspace share the screen through this switch. */}
      {view.tabs.length > 0 && !fullWidth && (
        <div role="tablist" aria-label={t("workspace.phonePanes")} className="flex shrink-0 gap-1 border-b bg-background px-3 py-1.5 md:hidden" data-testid="phone-panes">
          {(["conversation", "workspace"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={phonePane === p}
              onClick={() => setPhonePane(p)}
              className={cn(
                "flex-1 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground",
                phonePane === p && "bg-accent text-accent-foreground",
              )}
            >
              {p === "conversation" ? t("conversation.label") : t("workspace.tabs")}
            </button>
          ))}
        </div>
      )}
      <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 outline-none">
        {!fullWidth && (
          <ConversationPanel key={`${project.id}:${stageKey}`} className={cn(view.tabs.length > 0 && phonePane !== "conversation" && "max-md:hidden")} />
        )}
        {view.tabs.length > 0 && (
          <WorkspacePanel
            tabs={view.tabs}
            fullWidth={fullWidth}
            onFullWidthChange={setFullWidth}
            className={cn(!fullWidth && phonePane !== "workspace" && "max-md:hidden")}
          />
        )}
      </main>
    </WorkspaceContext.Provider>
  );
}
