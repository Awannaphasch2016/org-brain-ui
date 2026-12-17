"use client";

import Link from "next/link";
import { FolderKanban, Lock, MessageCircleQuestion, Plus } from "lucide-react";
import { STAGE_KEYS } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { StatusBadge } from "@/components/common/status-badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/app/session";
import { cn } from "@/lib/utils";
import { HomeBriefing } from "@/components/home/home-briefing";

/** `briefing` false: the Projects page, which shows only the projects. */
export function HomePage({ briefing = true }: { briefing?: boolean } = {}) {
  const { t, stageName, relativeTime } = useI18n();
  const services = useServices();
  const { session } = useSession();
  // D7 (TR-X-01): without project.create the button is replaced by the reason; the server refuses anyway.
  const canCreate = session.capabilities.includes("project.create");
  // A platform owner's Home opens with what needs them, the goals and the platform agents (first release step 6).
  const owner = session.capabilities.includes("report.read");
  const { data, error, loading, reload } = useLive(
    () => services.projects.list(),
    [],
    (cb) => services.projects.subscribeList(cb),
  );
  const projects = [...(data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-surface outline-none">
      <div className="mx-auto max-w-6xl px-8 py-10">
        {briefing && owner && <HomeBriefing />}
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t("home.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("home.subtitle")}</p>
          </div>
          {canCreate ? (
            <Button asChild size="lg">
              <Link href="/projects/new">
                <Plus aria-hidden />
                {t("home.create")}
              </Link>
            </Button>
          ) : (
            <p data-testid="create-not-allowed" className="flex max-w-sm items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t("home.createNotAllowed")}
            </p>
          )}
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : projects.length === 0 ? (
          <EmptyState icon={FolderKanban} title={t("home.empty")} hint={t(canCreate ? "home.emptyHint" : "home.emptyHintNoCreate")} className="rounded-xl border bg-card py-16" />
        ) : (
          <ul className="grid grid-cols-2 gap-4 xl:grid-cols-3" aria-label={t("home.title")}>
            {projects.map((p) => {
              const stageNo = STAGE_KEYS.indexOf(p.currentStage) + 1;
              return (
                <li key={p.id}>
                  <Link
                    href={`/projects/${p.id}/stages/${p.currentStage}`}
                    aria-label={t("home.openProject", { name: p.name })}
                    className="group flex h-full flex-col rounded-xl border bg-card p-5 shadow-xs transition hover:border-primary/40 hover:shadow-sm focus-visible:outline-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="font-semibold leading-snug group-hover:text-primary">{p.name}</h2>
                      <StatusBadge status={p.status} />
                    </div>
                    {p.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{p.description}</p>}
                    <div className="mt-5">
                      <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
                        <span>
                          {t("common.stage", { n: stageNo })} · {stageName(p.currentStage)}
                        </span>
                        <span>{stageNo}/{STAGE_KEYS.length}</span>
                      </div>
                      <div className="flex gap-1" aria-hidden>
                        {STAGE_KEYS.map((s, i) => (
                          <span
                            key={s}
                            className={cn(
                              "h-1.5 flex-1 rounded-full",
                              i < stageNo - 1 || p.status === "completed" ? "bg-primary" : i === stageNo - 1 ? "bg-primary/45" : "bg-muted",
                            )}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t pt-3 text-xs">
                      {p.pendingForMe > 0 ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-warning">
                          <MessageCircleQuestion className="size-3.5" aria-hidden />
                          {t("home.pending", { n: p.pendingForMe })}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{t("home.noPending")}</span>
                      )}
                      <span className="text-muted-foreground">{t("home.updated", { time: relativeTime(p.updatedAt) })}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
