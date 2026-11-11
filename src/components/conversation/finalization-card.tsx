"use client";

import { AlertOctagon, CheckCircle2, ExternalLink, GitBranch, Loader2 } from "lucide-react";
import type { HandoffRecord, Message } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { cn } from "@/lib/utils";

/** Simple "Finalizing Handoff" status inside the Stage 9 conversation (no progress dashboard). */
export function FinalizationCard({ message }: { message: Message }) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { data: h } = useProjectLive<HandoffRecord>(ws.projectId, () => services.handoff.get(ws.projectId), [], ["handoff.updated", "message.updated"]);
  const state = message.finalization ?? "finalizing";

  return (
    <div
      role="status"
      className={cn(
        "rounded-xl border p-4",
        state === "finalizing" && "border-primary/25 bg-info-soft",
        state === "completed" && "border-success/30 bg-success-soft",
        state === "failed" && "border-destructive/30 bg-danger-soft",
      )}
    >
      <div className="flex items-center gap-2">
        {state === "finalizing" && <Loader2 className="size-5 animate-spin text-primary" aria-hidden />}
        {state === "completed" && <CheckCircle2 className="size-5 text-success" aria-hidden />}
        {state === "failed" && <AlertOctagon className="size-5 text-destructive" aria-hidden />}
        <h3 className="text-base font-semibold">
          {state === "finalizing" ? t("finalization.finalizing") : state === "completed" ? t("finalization.completed") : t("finalization.failed")}
        </h3>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {state === "finalizing" ? t("finalization.finalizingHint") : state === "completed" ? t("finalization.completedHint") : t("finalization.failedHint")}
      </p>
      {state === "completed" && h && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{t("finalization.appRepo")}</dt>
          <dd>
            <a href={h.applicationRepository.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              <GitBranch className="size-3.5" aria-hidden />
              {h.applicationRepository.fullName}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </dd>
          <dt className="text-muted-foreground">{t("finalization.isoRepo")}</dt>
          <dd>
            <a href={h.isoRepository.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              <GitBranch className="size-3.5" aria-hidden />
              {h.isoRepository.fullName}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </dd>
          {h.commitSha && (
            <>
              <dt className="text-muted-foreground">{t("finalization.commit")}</dt>
              <dd className="font-mono text-xs leading-5">{h.commitSha}</dd>
            </>
          )}
          {h.ciVerification.map((v) => (
            <div key={v.id} className="contents">
              <dt className="text-muted-foreground">{t("finalization.actions")}</dt>
              <dd className="inline-flex items-center gap-1.5">
                {v.outcome === "pass" ? (
                  <CheckCircle2 className="size-3.5 text-success" aria-label={v.outcome} />
                ) : (
                  <AlertOctagon className="size-3.5 text-destructive" aria-label={v.outcome} />
                )}
                {v.label}
                {v.url && (
                  <a href={v.url} target="_blank" rel="noreferrer" className="text-primary hover:underline" aria-label={`${v.label} — GitHub Actions`}>
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
