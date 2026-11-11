"use client";

import Link from "next/link";
import { CheckCircle2, ChevronRight, ClipboardCheck, Inbox, MessageCircleQuestion } from "lucide-react";
import { STAGE_KEYS, type AttentionItem } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { cn } from "@/lib/utils";

export function attentionHref(item: AttentionItem) {
  const param = item.kind === "question" ? "question" : "review";
  return `/projects/${item.projectId}/stages/${item.stage}?${param}=${item.targetId}`;
}

export function WaitingPage() {
  const { t } = useI18n();
  const services = useServices();
  const { data, error, loading, reload } = useLive(() => services.attention.list(), [], (cb) => services.attention.subscribe(cb));
  const unanswered = data?.filter((i) => i.state === "unanswered") ?? [];
  const answered = data?.filter((i) => i.state === "answered") ?? [];

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-surface outline-none">
      <div className="mx-auto max-w-4xl px-8 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">{t("waiting.title")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("waiting.subtitle")}</p>
        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <>
            <Section title={t("waiting.unanswered")} items={unanswered} empty={t("waiting.emptyUnanswered")} />
            <Section title={t("waiting.answered")} items={answered} empty={t("waiting.emptyAnswered")} muted />
          </>
        )}
      </div>
    </main>
  );
}

function Section({ title, items, empty, muted }: { title: string; items: AttentionItem[]; empty: string; muted?: boolean }) {
  const { t, stageName, relativeTime, formatDateTime } = useI18n();
  const id = `section-${title.replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="mt-8">
      <h2 id={id} className="mb-3 flex items-center gap-2 text-sm font-semibold">
        {title}
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <EmptyState icon={muted ? Inbox : CheckCircle2} title={empty} className="rounded-xl border bg-card" />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {items.map((item) => {
            const Icon = item.kind === "question" ? MessageCircleQuestion : ClipboardCheck;
            return (
              <li key={item.id}>
                <Link
                  href={attentionHref(item)}
                  className="group flex items-center gap-4 px-4 py-3.5 transition hover:bg-muted/60 focus-visible:outline-offset-[-2px]"
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-lg",
                      muted ? "bg-muted text-muted-foreground" : "bg-accent text-accent-foreground",
                    )}
                  >
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.summary}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {item.projectName} · {t("common.stage", { n: STAGE_KEYS.indexOf(item.stage) + 1 })} {stageName(item.stage)} ·{" "}
                      {item.kind === "question" ? t("waiting.question") : t("waiting.approval")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        muted ? "bg-success-soft text-success" : "bg-warning-soft text-warning",
                      )}
                    >
                      {muted ? t("waiting.statusAnswered") : t("waiting.statusUnanswered")}
                    </span>
                    <time dateTime={item.activityAt} title={formatDateTime(item.activityAt)} className="text-xs text-muted-foreground">
                      {relativeTime(item.activityAt)}
                    </time>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground group-hover:text-foreground" aria-hidden />
                  <span className="sr-only">{t("waiting.open")}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
