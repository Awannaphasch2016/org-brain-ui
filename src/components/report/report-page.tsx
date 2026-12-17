"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import type { ReportGoal, ReportSpendGroup, ReportView } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { ErrorState, LoadingState } from "@/components/common/states";
import { cn } from "@/lib/utils";
import { everyWhileVisible } from "@/lib/visible-interval";

/** "12 Dec 2026", as on Costs, Spend and Platform agents, whatever the browser's locale (#151). */
const formatDate = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" }).format(new Date(iso));

/** The page reloads itself this often. */
const REFRESH_MS = 60_000;

const display = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
const usd = (value: number) => `$${value.toFixed(2)}`;
const millions = (value: number) => (value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e3 ? `${Math.round(value / 1e3)}k` : String(value));

const STATUS_STYLE: Record<string, { dot: string; text: string }> = {
  waits_owner: { dot: "bg-destructive", text: "text-destructive" },
  waits_agent: { dot: "bg-warning", text: "text-warning" },
  idle: { dot: "bg-muted-foreground", text: "text-muted-foreground" },
  moving: { dot: "bg-success", text: "text-success" },
  done: { dot: "bg-success", text: "text-success" },
};

/**
 * Report: the owner's goals, what needs the owner, and where model spend went.
 * Goal-first (owner, 15 Dec 2026; Figma DAH5IhsHvgvFHPNayzKgew, "R2 · Goal-first"). Platform owners only.
 */
export function ReportPage() {
  const { t, relativeTime, locale } = useI18n();
  const services = useServices();
  const { data, error, loading, reload } = useLive(
    () => services.report.get(),
    [],
    (onChange) => everyWhileVisible(onChange, REFRESH_MS),
  );

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-surface outline-none">
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{t("report.title")}</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {data ? t("report.period", { since: formatDate(data.since, locale), until: formatDate(data.until, locale) }) : t("report.subtitle")}
            </p>
          </div>
          {data ? (
            <p className="text-xs text-muted-foreground" data-testid="report-updated">
              {t("report.updated", { time: relativeTime(data.updatedAt) })}
            </p>
          ) : null}
        </div>
        {loading ? <LoadingState /> : error && !data ? <ErrorState error={error} onRetry={reload} /> : data ? <Body report={data} stale={Boolean(error)} /> : null}
      </div>
    </main>
  );
}

function Body({ report, stale }: { report: ReportView; stale: boolean }) {
  const { t } = useI18n();
  const active = report.goals.active;
  const count = (kind: string) => active.filter((goal) => goal.status.kind === kind).length;
  const waiting = count("waits_owner") + count("waits_agent");
  const idle = count("idle");
  const moving = count("moving");
  return (
    <div className="mt-6 space-y-6">
      {stale ? <p className="rounded-lg bg-warning-soft px-4 py-2.5 text-sm text-warning">{t("report.stale")}</p> : null}
      <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-5 py-3.5" data-testid="report-summary">
        <p className="min-w-0 flex-1 text-sm font-medium">
          {t("report.summary", { goals: active.length, moving, waiting, owner: count("waits_owner"), idle })}
        </p>
        <div className="flex flex-wrap gap-2">
          {report.needsYou ? <Pill tone="danger">{t("report.needYouPill", { n: report.needsYou.length })}</Pill> : null}
          <Pill tone="neutral">{t("report.spendPill", { amount: usd(report.spend.totalUsd) })}</Pill>
        </div>
      </section>
      <NeedsYou report={report} />
      <Goals report={report} />
      <Spend report={report} />
    </div>
  );
}

function Pill({ tone, children }: { tone: "danger" | "warning" | "neutral" | "accent" | "success"; children: React.ReactNode }) {
  const style = {
    danger: "bg-danger-soft text-destructive",
    warning: "bg-warning-soft text-warning",
    neutral: "bg-muted text-muted-foreground",
    accent: "bg-accent text-accent-foreground",
    success: "bg-success-soft text-success",
  }[tone];
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", style)}>{children}</span>;
}

function Card({ title, subtitle, action, children, testId }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode; testId?: string }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card" data-testid={testId} aria-label={title}>
      <div className="flex flex-wrap items-center gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function NeedsYou({ report }: { report: ReportView }) {
  const { t, relativeTime } = useI18n();
  const items = report.needsYou;
  return (
    <Card
      testId="report-needs-you"
      title={items ? t("report.needsYouTitle", { n: items.length }) : t("report.needsYouTitleUnknown")}
      subtitle={t("report.needsYouSubtitle")}
      action={
        <Link href="/platform-agents" className="text-sm font-medium hover:underline">
          {t("report.liveList")}
        </Link>
      }
    >
      {items == null ? (
        <p className="border-t px-5 py-4 text-sm text-muted-foreground">{t("report.busUnavailable")}</p>
      ) : items.length === 0 ? (
        <p className="border-t px-5 py-4 text-sm text-muted-foreground">{t("report.nothingNeedsYou")}</p>
      ) : (
        <ul className="divide-y border-t">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 px-5 py-3.5 md:flex-row md:items-center md:gap-4">
              <div className="flex w-52 shrink-0 items-center gap-2.5">
                <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                  {item.agent.charAt(0).toUpperCase()}
                </span>
                <span className="text-sm font-semibold">{display(item.agent)}</span>
              </div>
              <div className="min-w-0 flex-1">
                {/* Owner, 15 Dec 2026 (Figma DAH5IhsHvgvFHPNayzKgew, "R3", option A): the title is the link; a small ↗ says it opens elsewhere. */}
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noreferrer" className="group text-sm underline-offset-2 hover:underline focus-visible:underline">
                    {item.title}
                    <ExternalLink className="ml-1 inline size-3.5 align-[-2px] text-muted-foreground group-hover:text-foreground" aria-hidden />
                    <span className="sr-only"> {t("report.opensInNewTab")}</span>
                  </a>
                ) : (
                  <p className="text-sm">{item.title}</p>
                )}
                {item.reason ? <p className="mt-0.5 text-xs text-muted-foreground">{item.reason}</p> : null}
              </div>
              {item.since ? <Pill tone="warning">{t("report.waiting", { time: relativeTime(item.since) })}</Pill> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Goals({ report }: { report: ReportView }) {
  const { t, relativeTime } = useI18n();
  const { active, done, takenAt } = report.goals;
  return (
    <Card
      testId="report-goals"
      title={t("report.goalsTitle", { n: active.length })}
      subtitle={takenAt ? t("report.goalsSubtitle", { time: relativeTime(takenAt) }) : t("report.goalsNone")}
    >
      {active.length > 0 ? (
        <>
          <div className="hidden grid-cols-[48px_minmax(0,1fr)_300px_110px] gap-4 border-y bg-surface px-5 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground md:grid">
            <span>{t("report.colPriority")}</span>
            <span>{t("report.colGoal")}</span>
            <span>{t("report.colProgress")}</span>
            <span>{t("report.colDeadline")}</span>
          </div>
          <ul className="divide-y">
            {active.map((goal) => (
              <GoalRow key={goal.id} goal={goal} />
            ))}
          </ul>
        </>
      ) : null}
      {done.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3 text-xs text-muted-foreground">
          <Pill tone="success">{t("report.done")}</Pill>
          {done.map((goal) => t("report.doneGoal", { name: goal.name, closed: goal.closed, total: goal.total })).join(" · ")}
        </div>
      ) : null}
      {takenAt == null ? null : <p className="sr-only">{relativeTime(takenAt)}</p>}
    </Card>
  );
}

function GoalRow({ goal }: { goal: ReportGoal }) {
  const { t } = useI18n();
  const pct = goal.total > 0 ? Math.round((100 * goal.closed) / goal.total) : 0;
  const style = STATUS_STYLE[goal.status.kind] ?? STATUS_STYLE.idle;
  return (
    <li className="grid gap-2 px-5 py-3.5 md:grid-cols-[48px_minmax(0,1fr)_300px_110px] md:items-center md:gap-4" data-testid="report-goal">
      <span>{goal.priority ? <Pill tone={goal.priority === "P1" ? "accent" : "neutral"}>{goal.priority}</Pill> : <span className="text-xs text-muted-foreground">—</span>}</span>
      <div className="min-w-0">
        <p className="font-medium">{goal.name}</p>
        <p className={cn("mt-0.5 flex items-center gap-1.5 text-xs", style.text)}>
          <span aria-hidden className={cn("size-2 rounded-full", style.dot)} />
          {goal.status.text}
        </p>
      </div>
      <div>
        <p className="text-sm">
          <span className="font-semibold">{pct}%</span>{" "}
          <span className="text-xs text-muted-foreground">{t("report.tasksClosed", { closed: goal.closed, total: goal.total })}</span>
        </p>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={goal.name}>
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <span className="text-sm text-muted-foreground">{goal.deadline ?? "—"}</span>
    </li>
  );
}

function Spend({ report }: { report: ReportView }) {
  const { t } = useI18n();
  const spend = report.spend;
  const max = Math.max(0.0001, ...spend.byPhaseAgent.map((group) => group.costUsd));
  return (
    <Card testId="report-spend" title={t("report.spendTitle", { amount: usd(spend.totalUsd) })} subtitle={t("report.spendSubtitle", { calls: spend.calls })}>
      <div className="space-y-3 border-t px-5 py-4">
        <div className="flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-primary" /> {t("report.legendOwn")}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-primary/35" /> {t("report.legendSub")}
          </span>
        </div>
        {spend.byPhaseAgent.length === 0 ? <p className="text-sm text-muted-foreground">{t("report.noSpend")}</p> : spend.byPhaseAgent.map((group) => <SpendRow key={group.agent} group={group} max={max} />)}
      </div>
      <div className="space-y-1 border-t px-5 py-4 text-xs">
        <p className="font-semibold">{t("report.drivers")}</p>
        {spend.totalUsd > 0 ? <p>• {t("report.subagentShare", { pct: Math.round(spend.subagentShare * 100), amount: usd(spend.subagentUsd), total: usd(spend.totalUsd) })}</p> : null}
        {spend.drivers.slice(0, 1).map((driver) => (
          <p key={driver.agent}>
            •{" "}
            {t("report.topDriver", {
              agent: driver.agent,
              pct: spend.totalUsd > 0 ? Math.round((100 * driver.costUsd) / spend.totalUsd) : 0,
              amount: usd(driver.costUsd),
              calls: driver.calls,
              tokens: millions(driver.inputTokens),
              cached: driver.inputTokens > 0 ? Math.round((100 * driver.cachedTokens) / driver.inputTokens) : 0,
            })}
          </p>
        ))}
        <p className="text-muted-foreground">• {t("report.notCounted", { list: spend.notCounted.join(", ") })}</p>
      </div>
    </Card>
  );
}

function SpendRow({ group, max }: { group: ReportSpendGroup; max: number }) {
  const { t } = useI18n();
  const name = group.agent === "shared" ? t("report.sharedSubagents") : group.agent;
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)_64px] items-center gap-3" data-testid="report-spend-row">
      <span className="truncate text-sm font-medium">{name}</span>
      <div className="min-w-0">
        <div className="flex h-2.5 overflow-hidden rounded-sm" aria-hidden>
          <div className="bg-primary" style={{ width: `${(100 * group.ownUsd) / max}%` }} />
          <div className="bg-primary/35" style={{ width: `${(100 * group.subagentUsd) / max}%` }} />
        </div>
        {group.subagents.length > 0 ? (
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {t("report.subagents", { list: group.subagents.map((entry) => `${entry.agent} ${usd(entry.costUsd)}`).join(" · ") })}
          </p>
        ) : null}
      </div>
      <span className="text-right text-sm font-semibold tabular-nums">{usd(group.costUsd)}</span>
    </div>
  );
}
