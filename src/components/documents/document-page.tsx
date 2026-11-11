"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Download, Eye, Loader2, Lock, Pencil, Save } from "lucide-react";
import { STAGE_KEYS, type DocumentContent } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useNavigationGuard } from "@/hooks/use-navigation-guard";
import { useProject } from "@/components/project/project-context";
import { ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { Markdown } from "@/components/common/markdown";
import { Button } from "@/components/ui/button";
import { isServiceError } from "@/services/errors";
import { saveBlob } from "@/lib/download";
import { Notice, UnavailableFile, ViewerShell } from "./viewer-shell";
import { TextEditor } from "./text-editor";

/** Full-width viewer/editor for factory-generated ISO work products. */
export function DocumentPage({ documentId }: { documentId: string }) {
  const { t, stageName, relativeTime, formatDateTime } = useI18n();
  const services = useServices();
  const { project, can } = useProject();
  const { data: doc, error, loading, reload } = useProjectLive<DocumentContent>(
    project.id,
    () => services.documents.get(project.id, documentId),
    [documentId],
    ["documents.updated", "stage.updated", "project.updated"],
  );
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [baseVersion, setBaseVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [original, setOriginal] = useState("");
  const dirty = editing && draft !== original;

  useNavigationGuard(dirty, t("common.unsavedChanges"));

  // Opening a deliverable counts toward the reviewer's "opened every deliverable" requirement.
  useEffect(() => {
    services.approvals.recordDocumentOpened(project.id, documentId).catch(() => undefined);
  }, [services, project.id, documentId]);

  if (loading) return <LoadingState className="flex-1" />;
  if (isServiceError(error, "not_found")) return <UnavailableFile />;
  if (!doc) return <ErrorState error={error} onRetry={reload} className="flex-1" />;

  const stageStatus = project.stages.find((s) => s.key === doc.stage)?.status;
  const readOnlyReason = doc.lockedByAi
    ? t("viewer.readOnlyLocked")
    : stageStatus === "completed" || project.status === "completed" || project.status === "cancelled"
      ? t("viewer.readOnlyCompleted")
      : !can("document.edit")
        ? t("viewer.readOnlyPermission")
        : null;

  const startEdit = () => {
    setDraft(doc.content);
    setOriginal(doc.content);
    setBaseVersion(doc.version);
    setConflict(false);
    setEditing(true);
  };
  const save = async () => {
    setSaving(true);
    try {
      const saved = await services.documents.save(project.id, doc.id, { content: draft, baseVersion });
      setBaseVersion(saved.version);
      setEditing(false);
      toast.success(t("viewer.savedVersion", { n: saved.version }));
    } catch (e) {
      if (isServiceError(e, "conflict")) setConflict(true);
      else toast.error(errorMessage(t, e));
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    if (dirty && !window.confirm(t("common.unsavedChanges"))) return;
    setEditing(false);
  };

  return (
    <ViewerShell
      title={doc.title}
      meta={
        <>
          <span>
            {t("common.stage", { n: STAGE_KEYS.indexOf(doc.stage) + 1 })} · {stageName(doc.stage)}
          </span>
          <span>{t("deliverables.version", { n: doc.version })}</span>
          <time dateTime={doc.updatedAt} title={formatDateTime(doc.updatedAt)}>
            {t("viewer.updated", { time: relativeTime(doc.updatedAt) })}
          </time>
          <span className={doc.processing === "ready" ? "text-success" : ""}>
            {doc.processing === "ready" ? t("deliverables.ready") : t("deliverables.notReady")}
          </span>
          {editing && dirty && <span className="font-medium text-warning">● {t("viewer.unsaved")}</span>}
        </>
      }
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const { filename, blob } = await services.documents.download(project.id, doc.id);
              saveBlob(filename, blob);
            }}
          >
            <Download aria-hidden />
            {t("common.download")}
          </Button>
          {editing ? (
            <>
              <Button variant="ghost" size="sm" onClick={discard}>
                <Eye aria-hidden />
                {t("viewer.discard")}
              </Button>
              <Button size="sm" onClick={save} disabled={saving || !dirty}>
                {saving ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
                {t("common.save")}
              </Button>
            </>
          ) : (
            !readOnlyReason && (
              <Button size="sm" onClick={startEdit}>
                <Pencil aria-hidden />
                {t("viewer.edit")}
              </Button>
            )
          )}
        </>
      }
      notice={
        conflict ? (
          <Notice tone="warning">{t("viewer.conflict")}</Notice>
        ) : readOnlyReason && !editing ? (
          <Notice tone={doc.lockedByAi ? "warning" : "info"}>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="size-3.5" aria-hidden />
              {readOnlyReason}
            </span>
          </Notice>
        ) : null
      }
    >
      {editing ? (
        <TextEditor value={draft} onChange={setDraft} markdown label={doc.title} />
      ) : (
        <div className="h-full overflow-y-auto scrollbar-thin">
          <article className="mx-auto my-8 max-w-4xl rounded-xl border bg-background px-12 py-10 shadow-xs">
            <Markdown>{doc.content}</Markdown>
          </article>
        </div>
      )}
    </ViewerShell>
  );
}
