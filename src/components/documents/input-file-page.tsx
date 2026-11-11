"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Eye, FileUp, Loader2, Lock, Pencil, Save } from "lucide-react";
import type { InputFileContent } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useNavigationGuard } from "@/hooks/use-navigation-guard";
import { useProject } from "@/components/project/project-context";
import { ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { Markdown } from "@/components/common/markdown";
import { Button } from "@/components/ui/button";
import { isServiceError } from "@/services/errors";
import { readUpload, saveBlob } from "@/lib/download";
import { Notice, UnavailableFile, ViewerShell } from "./viewer-shell";
import { TextEditor } from "./text-editor";

/** Full-width viewer/editor for original Project Inputs. */
export function InputFilePage({ nodeId }: { nodeId: string }) {
  const { t, relativeTime, formatDateTime } = useI18n();
  const services = useServices();
  const { project } = useProject();
  const replaceRef = useRef<HTMLInputElement>(null);
  const { data, error, loading, reload } = useProjectLive<InputFileContent>(
    project.id,
    () => services.inputs.get(project.id, nodeId),
    [nodeId],
    ["inputs.updated", "project.updated"],
  );
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [original, setOriginal] = useState("");
  const [saving, setSaving] = useState(false);
  const dirty = editing && draft !== original;
  useNavigationGuard(dirty, t("common.unsavedChanges"));

  if (loading) return <LoadingState className="flex-1" />;
  if (isServiceError(error, "not_found")) return <UnavailableFile />;
  if (!data) return <ErrorState error={error} onRetry={reload} className="flex-1" />;

  const { node, text } = data;
  const isMarkdown = /\.md$/i.test(node.name) || node.mimeType === "text/markdown";
  const binary = !node.editable && text !== null && /pdf|word|officedocument|octet/.test(node.mimeType ?? "");
  const canEdit = node.editable && text !== null;

  const save = async () => {
    setSaving(true);
    try {
      await services.inputs.saveText(project.id, node.id, draft);
      setOriginal(draft);
      setEditing(false);
      toast.success(t("common.saved"));
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ViewerShell
      title={node.name}
      meta={
        <>
          <span>{t("deliverables.inputs")}</span>
          {node.size !== undefined && <span>{t("viewer.size", { n: Math.max(1, Math.round(node.size / 1024)) })}</span>}
          <time dateTime={node.updatedAt} title={formatDateTime(node.updatedAt)}>
            {t("viewer.updated", { time: relativeTime(node.updatedAt) })}
          </time>
          <span className={node.processing === "ready" ? "text-success" : ""}>
            {node.processing === "ready" ? t("deliverables.ready") : t("deliverables.notReady")}
          </span>
          {dirty && <span className="font-medium text-warning">● {t("viewer.unsaved")}</span>}
        </>
      }
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const { filename, blob } = await services.inputs.download(project.id, node.id);
              saveBlob(filename, blob);
            }}
          >
            <Download aria-hidden />
            {t("common.download")}
          </Button>
          {node.editable && !editing && (
            <>
              <input
                ref={replaceRef}
                type="file"
                className="sr-only"
                tabIndex={-1}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    try {
                      await services.inputs.replaceFile(project.id, node.id, await readUpload(f));
                      toast.success(t("common.saved"));
                    } catch (err) {
                      toast.error(errorMessage(t, err));
                    }
                  }
                  e.target.value = "";
                }}
              />
              <Button variant="outline" size="sm" onClick={() => replaceRef.current?.click()}>
                <FileUp aria-hidden />
                {t("common.replace")}
              </Button>
            </>
          )}
          {editing ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => (!dirty || window.confirm(t("common.unsavedChanges"))) && setEditing(false)}>
                <Eye aria-hidden />
                {t("viewer.discard")}
              </Button>
              <Button size="sm" onClick={save} disabled={saving || !dirty}>
                {saving ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
                {t("common.save")}
              </Button>
            </>
          ) : (
            canEdit && (
              <Button
                size="sm"
                onClick={() => {
                  setDraft(text ?? "");
                  setOriginal(text ?? "");
                  setEditing(true);
                }}
              >
                <Pencil aria-hidden />
                {t("viewer.edit")}
              </Button>
            )
          )}
        </>
      }
      notice={
        !canEdit ? (
          <Notice>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="size-3.5" aria-hidden />
              {binary || text === null ? t("viewer.readOnlyFormat") : t("viewer.readOnlyPermission")}
            </span>
          </Notice>
        ) : null
      }
    >
      {editing ? (
        <TextEditor value={draft} onChange={setDraft} markdown={isMarkdown} label={node.name} />
      ) : (
        <div className="h-full overflow-y-auto scrollbar-thin">
          <article className="mx-auto my-8 max-w-4xl rounded-xl border bg-background px-10 py-8 shadow-xs">
            {binary && <p className="mb-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("viewer.extractedText")}</p>}
            {text === null ? (
              <p className="text-sm text-muted-foreground">{t("viewer.readOnlyFormat")}</p>
            ) : isMarkdown ? (
              <Markdown>{text}</Markdown>
            ) : (
              <pre className="whitespace-pre-wrap font-mono text-[13px] leading-6">{text}</pre>
            )}
          </article>
        </div>
      )}
    </ViewerShell>
  );
}
