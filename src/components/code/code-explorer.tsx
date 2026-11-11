"use client";

import { useState } from "react";
import { ChevronRight, Code2, FileCode2, Folder, FolderOpen, Lock } from "lucide-react";
import type { CodeFile, CodeTreeNode } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { EmptyState, LoadingState } from "@/components/common/states";
import { cn } from "@/lib/utils";

/** Read-only code explorer. Users cannot edit generated code. */
export function CodeExplorer() {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { data: tree, loading } = useProjectLive<CodeTreeNode[]>(ws.projectId, () => services.code.getTree(ws.projectId), [], ["code.updated"]);
  const [picked, setPicked] = useState<{ path: string; focus: string | null } | null>(null);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const firstFile = tree?.find((n) => n.kind === "file")?.path ?? null;
  // A new focus request from the conversation wins over an earlier manual pick.
  const selected = picked && picked.focus === ws.codeFocus ? picked.path : (ws.codeFocus ?? picked?.path ?? firstFile);
  const setSelected = (path: string) => setPicked({ path, focus: ws.codeFocus });
  const isOpen = (path: string) => overrides[path] ?? (!path.includes("/") || Boolean(selected?.startsWith(path + "/")));

  const { data: file } = useProjectLive<CodeFile | null>(
    ws.projectId,
    () => (selected ? services.code.getFile(ws.projectId, selected).catch(() => null) : Promise.resolve(null)),
    [selected],
    ["code.updated"],
  );

  if (loading) return <LoadingState />;
  if (!tree?.length) return <EmptyState icon={Code2} title={t("code.empty")} className="h-full" />;

  const toggle = (path: string) => setOverrides((o) => ({ ...o, [path]: !isOpen(path) }));

  const renderNodes = (nodes: CodeTreeNode[], depth: number) => (
    <ul role={depth === 0 ? "tree" : "group"} aria-label={depth === 0 ? t("code.explorer") : undefined}>
      {nodes.map((n) => {
        const open = isOpen(n.path);
        return (
          <li key={n.path} role="treeitem" aria-expanded={n.kind === "dir" ? open : undefined} aria-selected={n.kind === "file" ? selected === n.path : undefined}>
            <button
              type="button"
              onClick={() => (n.kind === "dir" ? toggle(n.path) : setSelected(n.path))}
              className={cn(
                "flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs hover:bg-muted",
                selected === n.path && "bg-accent font-medium text-accent-foreground",
              )}
              style={{ paddingLeft: 6 + depth * 12 }}
            >
              {n.kind === "dir" ? (
                <>
                  <ChevronRight className={cn("size-3 shrink-0 transition-transform", open && "rotate-90")} aria-hidden />
                  {open ? <FolderOpen className="size-3.5 shrink-0 text-primary/70" aria-hidden /> : <Folder className="size-3.5 shrink-0 text-primary/70" aria-hidden />}
                </>
              ) : (
                <FileCode2 className="ml-[18px] size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="truncate">{n.name}</span>
            </button>
            {n.kind === "dir" && open && n.children && renderNodes(n.children, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  const lines = file?.content.split("\n") ?? [];
  return (
    <div className="flex h-full">
      <div className="w-56 shrink-0 overflow-y-auto border-r bg-surface p-2 scrollbar-thin">
        <p className="mb-1 px-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t("code.explorer")}</p>
        {renderNodes(tree, 0)}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {file ? (
          <>
            <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-xs">
              <span className="truncate font-mono">{file.path}</span>
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                <Lock className="size-3" aria-hidden />
                {t("code.readOnly")}
              </span>
            </div>
            <pre className="flex-1 overflow-auto bg-[#fbfcfe] py-2 font-mono text-[12.5px] leading-5 scrollbar-thin" tabIndex={0} aria-label={file.path}>
              <code>
                {lines.map((l, i) => (
                  <div key={i} className="flex">
                    <span className="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground/60" aria-hidden>
                      {i + 1}
                    </span>
                    <span className="whitespace-pre pr-4">{l || " "}</span>
                  </div>
                ))}
              </code>
            </pre>
          </>
        ) : (
          <EmptyState title={t("code.selectFile")} className="h-full" />
        )}
      </div>
    </div>
  );
}
