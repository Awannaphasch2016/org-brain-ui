"use client";

import Link from "next/link";
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  FileText,
  FolderTree,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  Loader2,
  PackageCheck,
} from "lucide-react";
import type { HandoffRecord, Message } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { cn } from "@/lib/utils";

/**
 * Closing the project after the Closure card is approved, inside the
 * conversation. While it runs it is a simple status; once closed it reads like
 * a project README for whoever takes over: what's done, what was delivered and
 * where (including production), and what to do next.
 */
export function FinalizationCard({ message }: { message: Message }) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { data: h } = useProjectLive<HandoffRecord>(ws.projectId, () => services.handoff.get(ws.projectId), [], ["handoff.updated", "message.updated"]);
  const state = message.finalization ?? "finalizing";

  if (state === "completed" && h) return <ClosureReadme h={h} />;

  return (
    <div
      role="status"
      className={cn(
        "rounded-xl border p-4",
        state === "finalizing" && "border-primary/25 bg-info-soft",
        state === "failed" && "border-destructive/30 bg-danger-soft",
      )}
    >
      <div className="flex items-center gap-2">
        {state === "failed" ? (
          <AlertOctagon className="size-5 text-destructive" aria-hidden />
        ) : (
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden />
        )}
        <h3 className="text-base font-semibold">{state === "failed" ? t("finalization.failed") : t("finalization.finalizing")}</h3>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{state === "failed" ? t("finalization.failedHint") : t("finalization.finalizingHint")}</p>
    </div>
  );
}

function ClosureReadme({ h }: { h: HandoffRecord }) {
  const { t } = useI18n();
  const ws = useWorkspace();
  const guide = (kind: "setup" | "release" | "closure") => h.guides?.find((g) => g.kind === kind)?.documentId;
  const next: { label: string; doc?: string }[] = [
    { label: t("finalization.next1"), doc: guide("setup") },
    { label: t("finalization.next2"), doc: guide("release") },
    { label: t("finalization.next3") },
  ];

  return (
    <section role="status" aria-labelledby="closure-title" className="overflow-hidden rounded-xl border border-success/30 bg-background">
      <header className="flex items-start gap-3 border-b border-success/20 bg-success-soft px-5 py-4">
        <PackageCheck className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
        <div>
          <h3 id="closure-title" className="text-base font-semibold">
            {t("finalization.completed")}
          </h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("finalization.completedHint")}</p>
        </div>
      </header>

      <div className="divide-y">
        {/* 1. What's been completed */}
        <div className="px-5 py-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">1 · {t("finalization.doneTitle")}</h4>
          <ul className="space-y-1.5 text-sm">
            <li className="flex gap-2">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
              {t("finalization.doneStages", { n: h.approvalCount ?? 10 })}
            </li>
            {h.productionUrl && (
              <li className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                {t("finalization.doneRelease")}
              </li>
            )}
          </ul>
        </div>

        {/* 2. What was delivered and where */}
        <div className="px-5 py-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">2 · {t("finalization.producedTitle")}</h4>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
            {h.productionUrl && (
              <>
                <dt className="text-muted-foreground">{t("finalization.production")}</dt>
                <dd>
                  <a href={h.productionUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                    <Globe className="size-3.5" aria-hidden />
                    {h.productionUrl}
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                </dd>
              </>
            )}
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
                <dd className="inline-flex items-center gap-1 font-mono text-xs">
                  <GitCommitHorizontal className="size-3.5 text-muted-foreground" aria-hidden />
                  {h.commitSha}
                </dd>
              </>
            )}
            <dt className="text-muted-foreground">{t("deliverables.iso")}</dt>
            <dd>
              <button type="button" onClick={() => ws.setTab("deliverables")} className="inline-flex items-center gap-1 text-primary hover:underline">
                <FolderTree className="size-3.5" aria-hidden />
                {t("finalization.isoDocs", { n: h.publishedDocumentIds.length })}
              </button>
            </dd>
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
        </div>

        {/* 3. What to do next */}
        <div className="px-5 py-4">
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">3 · {t("finalization.nextTitle")}</h4>
          <ol className="space-y-2 text-sm">
            {next.map((n, i) => (
              <li key={i} className="flex items-start gap-2">
                <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="flex-1">
                  {i + 1}. {n.label}
                </span>
                {n.doc && (
                  <Link href={ws.documentHref(n.doc)} className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline">
                    <FileText className="size-3.5" aria-hidden />
                    {t("finalization.openGuide")}
                    <ArrowRight className="size-3" aria-hidden />
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
