"use client";

import { Code2, FolderTree, MonitorPlay } from "lucide-react";
import type { WorkspaceTab } from "@/domain/types";
import { useI18n } from "@/i18n";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useWorkspace } from "./workspace-context";
import { PreviewTab } from "@/components/preview/preview-tab";
import { CodeExplorer } from "@/components/code/code-explorer";
import { DeliverablesTab } from "@/components/deliverables/deliverables-tab";

const ICONS = { preview: MonitorPlay, code: Code2, deliverables: FolderTree } as const;

/** Right-hand contextual workspace. Fixed width (no drag-resizing). */
export function WorkspacePanel({
  tabs,
  fullWidth,
  onFullWidthChange,
  className,
}: {
  tabs: WorkspaceTab[];
  fullWidth: boolean;
  onFullWidthChange: (v: boolean) => void;
  className?: string;
}) {
  const { t } = useI18n();
  const ws = useWorkspace();
  const active = ws.activeTab ?? tabs[0];

  return (
    <aside
      aria-label={t("workspace.tabs")}
      className={cn(
        "flex min-h-0 flex-col bg-background max-md:w-full max-md:flex-1 md:border-l",
        fullWidth ? "flex-1" : "md:w-[44%] md:min-w-[340px] md:max-w-[760px] md:shrink-0",
        className,
      )}
    >
      <Tabs value={active} onValueChange={(v) => ws.setTab(v as WorkspaceTab)} className="flex min-h-0 flex-1 flex-col gap-0">
        <div className="flex h-11 shrink-0 items-center border-b px-3">
          <TabsList variant="line" aria-label={t("workspace.tabs")}>
            {tabs.map((tab) => {
              const Icon = ICONS[tab];
              return (
                <TabsTrigger key={tab} value={tab} className="gap-1.5 px-3">
                  <Icon className="size-4" aria-hidden />
                  {t(`workspace.${tab}`)}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        {tabs.includes("preview") && (
          <TabsContent value="preview" className="m-0 min-h-0 flex-1 data-[state=inactive]:hidden" forceMount>
            <PreviewTab fullWidth={fullWidth} onFullWidthChange={onFullWidthChange} />
          </TabsContent>
        )}
        {tabs.includes("code") && (
          <TabsContent value="code" className="m-0 min-h-0 flex-1">
            <CodeExplorer />
          </TabsContent>
        )}
        {tabs.includes("deliverables") && (
          <TabsContent value="deliverables" className="m-0 min-h-0 flex-1">
            <DeliverablesTab />
          </TabsContent>
        )}
      </Tabs>
    </aside>
  );
}
