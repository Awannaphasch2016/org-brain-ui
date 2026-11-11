"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, FileText, Folder, FolderOpen, Info, Loader2, Lock } from "lucide-react";
import { STAGE_KEYS, type DeliverableFolder, type DeliverableStructure, type DocumentSummary } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { EmptyState, LoadingState } from "@/components/common/states";
import { InputsManager } from "@/components/inputs/inputs-manager";
import { cn } from "@/lib/utils";

/** Deliverables tab: factory-generated ISO work products and original Project Inputs, kept separate. */
export function DeliverablesTab() {
  const { t } = useI18n();
  const ws = useWorkspace();
  const [view, setView] = useState<"iso" | "inputs">(ws.stage === "intake" ? "inputs" : "iso");

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b px-3 py-2" role="radiogroup" aria-label={t("workspace.deliverables")}>
        {(["iso", "inputs"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={view === v}
            onClick={() => setView(v)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
              view === v && "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {v === "iso" ? t("deliverables.iso") : t("deliverables.inputs")}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-3 scrollbar-thin">
        {view === "iso" ? <IsoTree /> : <InputsManager inputHref={ws.inputHref} />}
      </div>
    </div>
  );
}

function IsoTree() {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { data, loading } = useProjectLive<{ structure: DeliverableStructure; docs: DocumentSummary[] }>(
    ws.projectId,
    async () => {
      const [structure, docs] = await Promise.all([services.documents.getStructure(ws.projectId), services.documents.list(ws.projectId)]);
      return { structure, docs };
    },
    [],
    ["documents.updated", "stage.updated"],
  );
  if (loading || !data) return <LoadingState />;
  const byId = new Map(data.docs.map((d) => [d.id, d]));

  return (
    <div>
      {data.structure.representative && (
        <p className="mb-3 flex items-start gap-2 rounded-md bg-info-soft px-3 py-2 text-xs text-accent-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {t("deliverables.representative")}
        </p>
      )}
      {data.docs.length === 0 && <EmptyState icon={FileText} title={t("deliverables.empty")} />}
      <ul role="tree" aria-label={t("deliverables.iso")}>
        {data.structure.root.children.map((f) => (
          <FolderNode key={f.id} folder={f} byId={byId} depth={0} />
        ))}
      </ul>
    </div>
  );
}

function hasDocs(f: DeliverableFolder): boolean {
  return f.documentIds.length > 0 || f.children.some(hasDocs);
}

function FolderNode({ folder, byId, depth }: { folder: DeliverableFolder; byId: Map<string, DocumentSummary>; depth: number }) {
  const { t } = useI18n();
  const ws = useWorkspace();
  const [open, setOpen] = useState(hasDocs(folder));
  return (
    <li role="treeitem" aria-expanded={open} aria-selected={false} aria-label={folder.name}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-sm hover:bg-muted"
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden />
        {open ? <FolderOpen className="size-4 text-primary/70" aria-hidden /> : <Folder className="size-4 text-primary/70" aria-hidden />}
        <span className={cn("truncate font-medium", !hasDocs(folder) && "text-muted-foreground")}>{folder.name}</span>
      </button>
      {open && (
        <ul role="group">
          {folder.children.map((c) => (
            <FolderNode key={c.id} folder={c} byId={byId} depth={depth + 1} />
          ))}
          {folder.documentIds.map((id) => {
            const d = byId.get(id);
            if (!d) return null;
            return (
              <li key={id} role="treeitem" aria-selected={false} aria-label={d.title}>
                <Link
                  href={ws.documentHref(id)}
                  className="group flex items-center gap-2 rounded-md py-1.5 pr-2 text-sm hover:bg-muted"
                  style={{ paddingLeft: 24 + (depth + 1) * 14 }}
                >
                  <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 truncate group-hover:text-primary">{d.title}</span>
                  {d.changedInRound && <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-foreground">{t("deliverables.changed")}</span>}
                  {d.lockedByAi && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground" title={t("deliverables.locked")}>
                      <Lock className="size-3" aria-hidden />
                      <span className="sr-only">{t("deliverables.locked")}</span>
                    </span>
                  )}
                  {d.processing === "not_ready" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      <Loader2 className="size-2.5 animate-spin" aria-hidden />
                      {t("deliverables.notReady")}
                    </span>
                  ) : (
                    <span className="rounded-full bg-success-soft px-1.5 py-0.5 text-[10px] text-success">{t("deliverables.ready")}</span>
                  )}
                  <span className="w-8 text-right text-[11px] text-muted-foreground">{t("deliverables.version", { n: d.version })}</span>
                  <span className="hidden w-14 text-right text-[11px] text-muted-foreground 2xl:inline">
                    {t("deliverables.stageBadge", { n: STAGE_KEYS.indexOf(d.stage) + 1 })}
                  </span>
                </Link>
              </li>
            );
          })}
          {!hasDocs(folder) && folder.children.length === 0 && (
            <li className="py-1 text-xs text-muted-foreground" style={{ paddingLeft: 24 + (depth + 1) * 14 }}>
              {t("deliverables.emptyFolder")}
            </li>
          )}
        </ul>
      )}
    </li>
  );
}
