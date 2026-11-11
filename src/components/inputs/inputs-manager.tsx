"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FolderPlus, FolderUp, Loader2, MoreHorizontal, Upload } from "lucide-react";
import type { InputNode, UploadInputFile } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useProject } from "@/components/project/project-context";
import { EmptyState, LoadingState, errorMessage } from "@/components/common/states";
import { FileTree, folderOptions } from "@/components/files/file-tree";
import { DeleteDialog, DuplicateDialog, MoveDialog, NameDialog } from "@/components/files/file-dialogs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isServiceError } from "@/services/errors";
import { readUpload, saveBlob } from "@/lib/download";

type DialogState =
  | { type: "newFolder"; parentId: string | null }
  | { type: "rename"; node: InputNode }
  | { type: "move"; node: InputNode }
  | { type: "delete"; node: InputNode }
  | { type: "duplicate"; name: string; resolve: (s: "replace" | "rename" | null) => void }
  | null;

/** Project Inputs: original client materials (separate from ISO deliverables). */
export function InputsManager({ inputHref }: { inputHref: (id: string) => string }) {
  const { t } = useI18n();
  const services = useServices();
  const router = useRouter();
  const { project, can } = useProject();
  const canManage = can("inputs.manage");
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<InputNode | null>(null);
  const uploadTarget = useRef<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busy, setBusy] = useState(false);

  const { data: nodes, loading } = useProjectLive<InputNode[]>(project.id, () => services.inputs.list(project.id), [], ["inputs.updated"]);

  const askDuplicate = (name: string) =>
    new Promise<"replace" | "rename" | null>((resolve) => setDialog({ type: "duplicate", name, resolve }));

  const uploadOne = async (parentId: string | null, file: UploadInputFile) => {
    try {
      await services.inputs.upload(project.id, parentId, [file]);
    } catch (e) {
      if (isServiceError(e, "conflict")) {
        const strategy = await askDuplicate(file.name);
        setDialog(null);
        if (strategy) await services.inputs.upload(project.id, parentId, [file], strategy);
      } else throw e;
    }
  };

  const ensureFolder = async (parentId: string | null, name: string, cache: Map<string, string>) => {
    const key = `${parentId}/${name}`;
    if (cache.has(key)) return cache.get(key)!;
    const latest = await services.inputs.list(project.id);
    const existing = latest.find((n) => n.parentId === parentId && n.kind === "folder" && n.name === name);
    const id = existing ? existing.id : (await services.inputs.createFolder(project.id, parentId, name)).id;
    cache.set(key, id);
    return id;
  };

  const upload = async (files: FileList | File[], parentId: string | null) => {
    setBusy(true);
    let count = 0;
    try {
      const cache = new Map<string, string>();
      for (const f of Array.from(files)) {
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
        let target = parentId;
        if (rel) {
          const parts = rel.split("/").slice(0, -1);
          for (const p of parts) target = await ensureFolder(target, p, cache);
        }
        await uploadOne(target, await readUpload(f));
        count++;
      }
      if (count) toast.success(t("inputs.uploaded", { n: count }));
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      throw new Error(isServiceError(e) ? e.message : errorMessage(t, e));
    }
  };

  if (loading) return <LoadingState />;
  const list = nodes ?? [];

  return (
    <div className="space-y-3">
      {canManage && (
        <div className="flex flex-wrap gap-2">
          <input ref={fileInput} type="file" multiple className="sr-only" tabIndex={-1} onChange={(e) => e.target.files && upload(e.target.files, uploadTarget.current).then(() => (e.target.value = ""))} />
          <input
            ref={folderInput}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            {...({ webkitdirectory: "" } as Record<string, string>)}
            onChange={(e) => e.target.files && upload(e.target.files, uploadTarget.current).then(() => (e.target.value = ""))}
          />
          <input
            ref={replaceInput}
            type="file"
            className="sr-only"
            tabIndex={-1}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              const node = replaceTarget.current;
              if (f && node) {
                try {
                  await services.inputs.replaceFile(project.id, node.id, await readUpload(f));
                } catch (err) {
                  toast.error(errorMessage(t, err));
                }
              }
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="outline" disabled={busy} onClick={() => ((uploadTarget.current = null), fileInput.current?.click())}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
            {t("inputs.upload")}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => ((uploadTarget.current = null), folderInput.current?.click())}>
            <FolderUp aria-hidden />
            {t("inputs.uploadFolder")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setDialog({ type: "newFolder", parentId: null })}>
            <FolderPlus aria-hidden />
            {t("inputs.newFolder")}
          </Button>
        </div>
      )}
      {list.length === 0 ? (
        <EmptyState title={t("inputs.empty")} className="rounded-md border border-dashed" />
      ) : (
        <FileTree
          nodes={list}
          label={t("deliverables.inputs")}
          onOpen={(n) => router.push(inputHref(n.id))}
          onMove={canManage ? (id, folder) => services.inputs.move(project.id, id, folder).catch((e) => toast.error(isServiceError(e) ? e.message : errorMessage(t, e))) : undefined}
          onDropFiles={canManage ? (files, folder) => upload(files, folder) : undefined}
          meta={(n) => (
            <>
              {n.system && <span className="shrink-0 rounded bg-muted px-1.5 text-[10px] text-muted-foreground">{t("inputs.systemFolder")}</span>}
              {n.kind === "file" && n.processing === "not_ready" && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground" title={t("deliverables.notReady")}>
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                  {t("deliverables.notReady")}
                </span>
              )}
              {n.kind === "file" && n.processing === "ready" && (
                <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-[11px] text-success">{t("deliverables.ready")}</span>
              )}
            </>
          )}
          actions={(n) => (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" aria-label={t("inputs.actions", { name: n.name })}>
                  <MoreHorizontal aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {n.kind === "file" && (
                  <>
                    <DropdownMenuItem onSelect={() => router.push(inputHref(n.id))}>{t("common.open")}</DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={async () => {
                        const { filename, blob } = await services.inputs.download(project.id, n.id);
                        saveBlob(filename, blob);
                      }}
                    >
                      {t("common.download")}
                    </DropdownMenuItem>
                  </>
                )}
                {canManage && n.kind === "folder" && !n.system && (
                  <>
                    <DropdownMenuItem onSelect={() => setDialog({ type: "newFolder", parentId: n.id })}>{t("inputs.newFolder")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => ((uploadTarget.current = n.id), fileInput.current?.click())}>{t("inputs.upload")}</DropdownMenuItem>
                  </>
                )}
                {canManage && !n.system && (
                  <>
                    <DropdownMenuSeparator />
                    {n.kind === "file" && (
                      <DropdownMenuItem onSelect={() => ((replaceTarget.current = n), replaceInput.current?.click())}>{t("common.replace")}</DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setDialog({ type: "rename", node: n })}>{t("common.rename")}</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setDialog({ type: "move", node: n })}>{t("common.move")}</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ type: "delete", node: n })}>
                      {t("common.delete")}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        />
      )}

      <NameDialog
        open={dialog?.type === "newFolder"}
        title={t("inputs.newFolder")}
        label={t("inputs.folderName")}
        submitLabel={t("common.create")}
        onOpenChange={(o) => !o && setDialog(null)}
        onSubmit={(name) => run(() => services.inputs.createFolder(project.id, dialog?.type === "newFolder" ? dialog.parentId : null, name))}
      />
      <NameDialog
        open={dialog?.type === "rename"}
        title={t("common.rename")}
        label={t("inputs.newName")}
        initial={dialog?.type === "rename" ? dialog.node.name : ""}
        submitLabel={t("common.save")}
        onOpenChange={(o) => !o && setDialog(null)}
        onSubmit={(name) => run(() => services.inputs.rename(project.id, (dialog as { node: InputNode }).node.id, name))}
      />
      <MoveDialog
        open={dialog?.type === "move"}
        name={dialog?.type === "move" ? dialog.node.name : ""}
        current={dialog?.type === "move" ? dialog.node.parentId : null}
        options={dialog?.type === "move" ? folderOptions(list.filter((n) => !n.system), dialog.node.id) : []}
        onOpenChange={(o) => !o && setDialog(null)}
        onSubmit={(folder) => run(() => services.inputs.move(project.id, (dialog as { node: InputNode }).node.id, folder))}
      />
      <DeleteDialog
        open={dialog?.type === "delete"}
        name={dialog?.type === "delete" ? dialog.node.name : ""}
        isFolder={dialog?.type === "delete" && dialog.node.kind === "folder"}
        onOpenChange={(o) => !o && setDialog(null)}
        onConfirm={async () => {
          const node = (dialog as { node: InputNode }).node;
          setDialog(null);
          try {
            await services.inputs.remove(project.id, node.id);
          } catch (e) {
            toast.error(errorMessage(t, e));
          }
        }}
      />
      <DuplicateDialog
        open={dialog?.type === "duplicate"}
        name={dialog?.type === "duplicate" ? dialog.name : ""}
        onChoose={(s) => dialog?.type === "duplicate" && dialog.resolve(s)}
        onOpenChange={(o) => {
          if (!o && dialog?.type === "duplicate") {
            dialog.resolve(null);
            setDialog(null);
          }
        }}
      />
    </div>
  );
}
