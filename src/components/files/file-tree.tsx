"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight, File, FileSpreadsheet, FileText, Folder, FolderOpen } from "lucide-react";
import { cn } from "@/lib/utils";

export interface TreeNodeLike {
  id: string;
  parentId: string | null;
  kind: "folder" | "file";
  name: string;
}

function fileIcon(name: string) {
  if (/\.(csv|xlsx?)$/i.test(name)) return FileSpreadsheet;
  if (/\.(md|txt|docx?|pdf)$/i.test(name)) return FileText;
  return File;
}

/**
 * Generic accessible folder tree used by Project Inputs and by the setup
 * staging tree. Mouse users can drag nodes onto folders; keyboard users use
 * the Move action provided by `actions`.
 */
export function FileTree<T extends TreeNodeLike>({
  nodes,
  label,
  onOpen,
  actions,
  meta,
  onMove,
  onDropFiles,
  defaultExpanded = true,
}: {
  nodes: T[];
  label: string;
  onOpen?: (node: T) => void;
  actions?: (node: T) => ReactNode;
  meta?: (node: T) => ReactNode;
  onMove?: (nodeId: string, folderId: string | null) => void;
  onDropFiles?: (files: FileList, folderId: string | null) => void;
  defaultExpanded?: boolean;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expandedOverride, setExpandedOverride] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null | undefined>(undefined);

  const isOpen = (id: string) => (defaultExpanded ? !collapsed.has(id) : expandedOverride.has(id));
  const toggle = (id: string) => {
    if (defaultExpanded) setCollapsed((s) => toggleSet(s, id));
    else setExpandedOverride((s) => toggleSet(s, id));
  };

  const children = (parentId: string | null) =>
    nodes
      .filter((n) => n.parentId === parentId)
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "folder" ? -1 : 1));

  const dropHandlers = (folderId: string | null) =>
    onMove || onDropFiles
      ? {
          onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setDropTarget(folderId);
          },
          onDragLeave: (e: React.DragEvent) => {
            e.stopPropagation();
            setDropTarget(undefined);
          },
          onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            e.stopPropagation();
            setDropTarget(undefined);
            const id = e.dataTransfer.getData("application/x-wewebplus-node");
            if (id && onMove) {
              if (id !== folderId) onMove(id, folderId);
            } else if (e.dataTransfer.files.length && onDropFiles) onDropFiles(e.dataTransfer.files, folderId);
          },
        }
      : {};

  const render = (parentId: string | null, depth: number): ReactNode => {
    const list = children(parentId);
    if (!list.length) return null;
    return (
      <ul role={depth === 0 ? "tree" : "group"} aria-label={depth === 0 ? label : undefined}>
        {list.map((n) => {
          const open = isOpen(n.id);
          const Icon = n.kind === "folder" ? (open ? FolderOpen : Folder) : fileIcon(n.name);
          return (
            <li key={n.id} role="treeitem" aria-expanded={n.kind === "folder" ? open : undefined} aria-selected={false} aria-label={n.name}>
              <div
                className={cn(
                  "group flex items-center gap-1 rounded-md pr-1 hover:bg-muted",
                  dropTarget === n.id && n.kind === "folder" && "bg-accent ring-1 ring-primary/40",
                )}
                style={{ paddingLeft: 4 + depth * 14 }}
                draggable={Boolean(onMove)}
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-wewebplus-node", n.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                {...(n.kind === "folder" ? dropHandlers(n.id) : {})}
              >
                {n.kind === "folder" ? (
                  <button
                    type="button"
                    onClick={() => toggle(n.id)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left text-sm"
                    aria-label={n.name}
                  >
                    <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden />
                    <Icon className="size-4 shrink-0 text-primary/70" aria-hidden />
                    <span className="truncate font-medium">{n.name}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpen?.(n)}
                    disabled={!onOpen}
                    className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pl-5 text-left text-sm enabled:hover:text-primary"
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">{n.name}</span>
                  </button>
                )}
                {meta?.(n)}
                {actions && <span className="shrink-0 opacity-70 group-hover:opacity-100 group-focus-within:opacity-100">{actions(n)}</span>}
              </div>
              {n.kind === "folder" && open && render(n.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div {...dropHandlers(null)} className={cn("min-h-24 rounded-md", dropTarget === null && "bg-accent/60 ring-1 ring-primary/30")}>
      {render(null, 0)}
    </div>
  );
}

function toggleSet(s: Set<string>, id: string) {
  const n = new Set(s);
  if (n.has(id)) n.delete(id);
  else n.add(id);
  return n;
}

/** Folder options ("/a/b") for Move dialogs, excluding a node and its descendants. */
export function folderOptions<T extends TreeNodeLike>(nodes: T[], exclude?: string) {
  const out: { id: string | null; path: string }[] = [{ id: null, path: "/" }];
  const walk = (parentId: string | null, prefix: string) => {
    nodes
      .filter((n) => n.kind === "folder" && n.parentId === parentId && n.id !== exclude)
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((f) => {
        out.push({ id: f.id, path: `${prefix}/${f.name}` });
        walk(f.id, `${prefix}/${f.name}`);
      });
  };
  walk(null, "");
  return out;
}
