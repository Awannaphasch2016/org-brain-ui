"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Info, Lock, RotateCw } from "lucide-react";
import type { BillingDate, SpendReport, SpendVendor } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { everyWhileVisible } from "@/lib/visible-interval";
import { cn } from "@/lib/utils";
import { dollars } from "@/components/costs/format";

/** Re-read every 10 minutes while visible: vendor billing moves slowly (#134). */
const REFRESH_MS = 10 * 60_000;

type Mode = "daily" | "running" | "calendar";

/**
 * Each vendor's colour, from brand roles only: Vercel first, OpenRouter second, then
 * the others in order. Neutral roles, so a vendor never borrows a status colour's meaning.
 */
const SERIES = ["var(--primary)", "var(--muted-foreground)", "var(--input)"];
const VENDOR_ORDER = ["vercel", "openrouter"];
export const vendorColor = (vendors: SpendVendor[], id: string) => {
  const known = VENDOR_ORDER.indexOf(id);
  const index =
    known >= 0
      ? known
      : VENDOR_ORDER.length +
        Math.max(
          0,
          vendors.filter((v) => !VENDOR_ORDER.includes(v.id)).findIndex((v) => v.id === id),
        );
  return SERIES[index % SERIES.length];
};

/** "Dec 5" from "2026-12-05", in the billing calendar (no time zone shift). */
function useDay() {
  const { locale } = useI18n();
  const fmt = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return (d: BillingDate) => fmt.format(new Date(`${d}T00:00:00Z`));
}
const daysBetween = (a: BillingDate, b: BillingDate) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const range = (amount: number) => `$${Math.round(amount)}`;

function TriangleDown(props: { className?: string; "aria-label"?: string }) {
  return (
    <svg viewBox="0 0 10 8" role="img" {...props}>
      <path d="M0 0h10L5 8z" fill="currentColor" />
    </svg>
  );
}
function TriangleUp(props: { className?: string; "aria-label"?: string }) {
  return (
    <svg viewBox="0 0 10 8" role="img" {...props}>
      <path d="M0 8h10L5 0z" fill="currentColor" />
    </svg>
  );
}

/**
 * Spend (#142): what the company pays each vendor. Platform owners only: the
 * top-bar link shows with the `spend.view` capability, and Org Brain refuses
 * the read to anyone else. Design: Figma PZuCRyovy7udRI6p9GzjSb, Round 6.
 */
export function SpendPage() {
  const { t } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const { data, error, loading, reload } = useLive(
    () => services.spend.get(),
    [],
    (onChange) => everyWhileVisible(onChange, REFRESH_MS),
  );

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-surface outline-none">
      <div className="mx-auto max-w-[760px] px-4 py-6 md:px-8 md:py-10">
        {!session.capabilities.includes("spend.view") ? (
          <EmptyState icon={Lock} title={t("spend.ownersOnly")} className="rounded-xl border bg-card" />
        ) : loading && !data ? (
          <LoadingState />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={reload} className="rounded-xl border bg-card" />
        ) : data ? (
          <Report report={data} onReload={reload} />
        ) : null}
      </div>
    </main>
  );
}

function Report({ report, onReload }: { report: SpendReport; onReload: () => void }) {
  const { t, formatDateTime } = useI18n();
  const day = useDay();
  const [mode, setMode] = useState<Mode>("daily");
  const { period } = report;
  const progress = Math.min(1, Math.max(0, daysBetween(period.start, period.today) / Math.max(1, daysBetween(period.start, period.end))));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t("spend.title")}</h1>
        <div
          className="flex min-w-48 flex-1 items-center gap-2 text-xs text-muted-foreground"
          aria-label={t("spend.periodLabel", { start: day(period.start), end: day(period.end), today: day(period.today) })}
        >
          <span>{day(period.start)}</span>
          <span className="relative h-px flex-1 bg-border" aria-hidden>
            <span className="absolute inset-y-0 left-0 bg-foreground" style={{ width: `${progress * 100}%` }} />
            <span className="absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" style={{ left: `${progress * 100}%` }} />
          </span>
          <span>{day(period.end)}</span>
        </div>
        <button type="button" onClick={onReload} className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground" title={t("spend.reload")}>
          <RotateCw className="size-3" aria-hidden />
          {t("spend.updated", { time: formatDateTime(report.updatedAt) })}
        </button>
      </header>

      <div className="grid gap-4 sm:grid-cols-[1fr_230px]">
        <BillCard report={report} onOpen={() => setMode("running")} />
        <YesterdayCard report={report} onOpen={() => setMode("daily")} />
      </div>

      <section className="rounded-xl border bg-card p-5" aria-label={t("spend.chartLabel")}>
        <div role="tablist" aria-label={t("spend.chartLabel")} className="inline-flex rounded-lg bg-muted p-0.5">
          {(["daily", "running", "calendar"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cn("rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground", mode === m && "bg-background text-foreground shadow-xs")}
            >
              {t(`spend.mode.${m}`)}
            </button>
          ))}
        </div>
        <div className="mt-4">{mode === "daily" ? <DailyChart report={report} /> : mode === "running" ? <RunningChart report={report} /> : <CalendarView report={report} />}</div>
      </section>

      <Vendors report={report} />
      <Changes report={report} />
      <Sources report={report} />
    </div>
  );
}

function BillCard({ report, onOpen }: { report: SpendReport; onOpen: () => void }) {
  const { t } = useI18n();
  const day = useDay();
  const { spent, forecast } = report.total;
  const scale = Math.max(report.budget ?? 0, forecast.high.amount, spent) || 1;
  const pct = (n: number) => `${(n / scale) * 100}%`;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" onClick={onOpen} className="group rounded-xl border bg-card p-4 text-left transition hover:border-primary hover:shadow-sm focus-visible:outline-2">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-attention" aria-hidden />
            {t("spend.bill")}
            <ChevronRight className="ml-auto size-3.5 text-primary opacity-0 group-hover:opacity-100" aria-hidden />
          </p>
          <p className="mt-2 flex items-center gap-2">
            <span className="text-[28px] leading-8 font-semibold tracking-tight tabular-nums">
              {range(forecast.low.amount)}–{range(forecast.high.amount)}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{day(report.period.end)}</span>
          </p>
          <div className="relative mt-3 h-1.5 rounded-full bg-muted" aria-hidden>
            <span className="absolute inset-y-0 rounded-full bg-[var(--warning-soft)]" style={{ left: pct(forecast.low.amount), width: pct(forecast.high.amount - forecast.low.amount) }} />
            <span className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: pct(spent) }} />
            {report.budget != null && <span className="absolute -top-1 h-3.5 w-0.5 bg-foreground" style={{ left: `calc(${pct(report.budget)} - 2px)` }} />}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px]">
            <span className="text-primary">{t("spend.now", { amount: range(spent) })}</span>
            {report.budget != null ? <span>{t("spend.budget", { amount: range(report.budget) })}</span> : <span />}
          </div>
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-xs">
        <span>{t("spend.spentSoFar")}</span>
        <span className="tabular-nums">{dollars(spent)}</span>
        <span>{t("spend.forecastOn", { date: day(report.period.end) })}</span>
        <span className="tabular-nums">
          {range(forecast.low.amount)}–{range(forecast.high.amount)}
        </span>
        {report.budget != null && (
          <>
            <span>{t("spend.budgetLabel")}</span>
            <span className="tabular-nums">{range(report.budget)}</span>
          </>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

function YesterdayCard({ report, onOpen }: { report: SpendReport; onOpen: () => void }) {
  const { t } = useI18n();
  const day = useDay();
  const { yesterday, average10d, previous10 } = report.total;
  const points = [...previous10.map((p) => p.amount), yesterday];
  const max = Math.max(...points, 0.01);
  const highest = previous10.reduce((best, p) => (p.amount > best.amount ? p : best), { date: "", amount: -1 });
  const below = yesterday <= average10d;
  const w = 180;
  const h = 40;
  const xy = (v: number, i: number) => [(i / Math.max(1, points.length - 1)) * w, h - (v / max) * (h - 4) - 2] as const;
  const path = points.map((v, i) => `${i ? "L" : "M"}${xy(v, i).join(",")}`).join(" ");
  const [lx, ly] = xy(yesterday, points.length - 1);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" onClick={onOpen} className="group rounded-xl border bg-card p-4 text-left transition hover:border-primary hover:shadow-sm focus-visible:outline-2">
          <p className="flex items-center text-xs text-muted-foreground">
            {t("spend.yesterday")}
            <ChevronRight className="ml-auto size-3.5 text-primary opacity-0 group-hover:opacity-100" aria-hidden />
          </p>
          <p className="mt-2 flex items-center gap-1.5">
            <span className="text-[28px] leading-8 font-semibold tracking-tight tabular-nums">{dollars(yesterday)}</span>
            {below ? (
              <TriangleDown className="size-3 text-success" aria-label={t("spend.belowAverage")} />
            ) : (
              <TriangleUp className="size-3 text-destructive" aria-label={t("spend.aboveAverage")} />
            )}
            <span className="text-xs text-muted-foreground">{t("spend.vsAverage", { amount: dollars(average10d) })}</span>
          </p>
          <svg viewBox={`-2 0 ${w + 4} ${h}`} className="mt-2 h-10 w-full" aria-hidden>
            <path d={path} fill="none" stroke="var(--primary)" strokeWidth="1.5" strokeLinejoin="round" />
            <circle cx={lx} cy={ly} r="2.5" fill="var(--primary)" />
          </svg>
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-xs">
        <span>{t("spend.yesterday")}</span>
        <span className="tabular-nums">{dollars(yesterday)}</span>
        <span>{t("spend.average10d")}</span>
        <span className="tabular-nums">{dollars(average10d)}</span>
        {highest.amount >= 0 && (
          <>
            <span>{t("spend.highest", { date: day(highest.date) })}</span>
            <span className="tabular-nums">{dollars(highest.amount)}</span>
          </>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

/** Each day's spend per vendor, stacked; the 10-day average and the 30-day 75th and 90th percentiles dashed. A bar opens that day by service. */
function DailyChart({ report }: { report: SpendReport }) {
  const { t } = useI18n();
  const day = useDay();
  const [open, setOpen] = useState<BillingDate | null>(null);
  const vendors = report.vendors.filter((v) => v.connected && v.daily?.length);
  const days = report.daily;
  const pct = report.total.percentiles;
  const max = Math.max(...days.map((d) => d.total), report.total.average10d, pct?.p75 ?? 0, pct?.p90 ?? 0, 0.01);
  // The two highest days carry their amount, as drawn.
  const labelled = new Set(
    [...days]
      .sort((a, b) => b.total - a.total)
      .slice(0, 2)
      .map((d) => d.date),
  );
  const avgPct = (report.total.average10d / max) * 100;
  const H = 160;

  if (!days.length) return <p className="py-10 text-center text-sm text-muted-foreground">{t("spend.noDays")}</p>;
  return (
    <div>
      <div className="relative" style={{ height: H + 20 }}>
        <div className="absolute inset-x-0 border-t border-dashed border-muted-foreground/50" style={{ bottom: 20 + (avgPct / 100) * H }} aria-hidden>
          <span className="absolute -top-4 right-0 text-[10px] text-foreground">{t("spend.avg", { amount: dollars(report.total.average10d) })}</span>
        </div>
        {pct && (
          <>
            <div className="absolute inset-x-0 border-t border-dotted border-foreground/45" style={{ bottom: 20 + (pct.p75 / max) * H }} aria-hidden>
              <span className="absolute top-0.5 left-0 text-[10px] text-muted-foreground">{t("spend.p75Short", { amount: dollars(pct.p75) })}</span>
            </div>
            <div className="absolute inset-x-0 border-t-2 border-dashed border-foreground/30" style={{ bottom: 20 + (pct.p90 / max) * H }} aria-hidden>
              <span className="absolute -top-4 left-0 text-[10px] text-muted-foreground">{t("spend.p90Short", { amount: dollars(pct.p90) })}</span>
            </div>
          </>
        )}
        <ol className="absolute inset-0 flex items-end gap-2">
          {days.map((d) => {
            const isOpen = open === d.date;
            return (
              <li key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : d.date)}
                  aria-expanded={isOpen}
                  aria-label={t("spend.dayBar", { date: day(d.date), amount: dollars(d.total) })}
                  title={`${day(d.date)} · ${dollars(d.total)}${d.estimated ? ` · ${t("spend.estimated")}` : ""}`}
                  className={cn("flex w-full max-w-10 flex-col-reverse rounded-sm focus-visible:outline-2", isOpen && "outline-2 outline-offset-2 outline-primary")}
                  style={{ height: (d.total / max) * H }}
                >
                  {vendors.map((v) => {
                    const amount = v.daily!.find((x) => x.date === d.date)?.total ?? 0;
                    return amount > 0 ? <span key={v.id} style={{ height: `${(amount / Math.max(d.total, 0.0001)) * 100}%`, background: vendorColor(report.vendors, v.id) }} /> : null;
                  })}
                </button>
                {labelled.has(d.date) && <span className="order-first mb-1 text-[10px] font-medium tabular-nums">{dollars(d.total)}</span>}
                <span className="mt-1 h-4 text-[10px] whitespace-nowrap text-muted-foreground">{day(d.date)}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <Legend report={report} average />
      {open && <DayBreakdown report={report} date={open} />}
    </div>
  );
}

function DayBreakdown({ report, date }: { report: SpendReport; date: BillingDate }) {
  const { t } = useI18n();
  const day = useDay();
  const rows = report.vendors.flatMap((v) => {
    const d = v.daily?.find((x) => x.date === date);
    if (!d || d.total <= 0) return [];
    const services = Object.entries(d.byService ?? {}).filter(([, n]) => n > 0);
    return (services.length ? services : [[v.name, d.total] as [string, number]]).map(([name, amount]) => ({ vendor: v, name, amount }));
  });
  const max = Math.max(...rows.map((r) => r.amount), 0.01);
  return (
    <div className="mt-4 rounded-lg bg-surface p-4">
      <h3 className="mb-2 text-xs font-semibold">{t("spend.dayTitle", { date: day(date) })}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("spend.dayNone")}</p>
      ) : (
        <ul className="space-y-1.5">
          {rows
            .sort((a, b) => b.amount - a.amount)
            .map((r) => (
              <li key={`${r.vendor.id}-${r.name}`} className="grid grid-cols-[1fr_1.2fr_64px] items-center gap-3 text-xs">
                <span className="truncate">
                  {r.name}
                  {report.vendors.filter((v) => v.connected).length > 1 && <span className="text-muted-foreground"> · {r.vendor.name}</span>}
                </span>
                <Bar value={r.amount / max} color={vendorColor(report.vendors, r.vendor.id)} />
                <span className="text-right tabular-nums">{dollars(r.amount)}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

/** Spend so far as a running total, then the forecast band to the bill date; a vendor's included credit dashed. */
function RunningChart({ report }: { report: SpendReport }) {
  const { t } = useI18n();
  const day = useDay();
  const { period, total } = report;
  const W = 640;
  const H = 170;
  const span = Math.max(1, daysBetween(period.start, period.end));
  const pts = report.daily.map((d, i) => ({ x: daysBetween(period.start, d.date) + 1, y: report.daily.slice(0, i + 1).reduce((sum, e) => sum + e.total, 0) }));
  const nowX = daysBetween(period.start, period.today);
  const top = Math.max(total.forecast.high.amount, total.spent, 1) * 1.08;
  const X = (x: number) => (x / span) * W;
  const Y = (y: number) => H - (y / top) * H;
  const line = [`M${X(0)},${Y(0)}`, ...pts.map((p) => `L${X(p.x)},${Y(p.y)}`)].join(" ");
  const creditVendor = report.vendors.find((v) => v.credit);
  const credit = creditVendor?.credit;
  return (
    <div>
      <svg
        viewBox={`0 -14 ${W} ${H + 34}`}
        className="w-full"
        role="img"
        aria-label={t("spend.runningLabel", { spent: dollars(total.spent), low: range(total.forecast.low.amount), high: range(total.forecast.high.amount) })}
      >
        <path d={`M${X(nowX)},${Y(total.spent)} L${X(span)},${Y(total.forecast.high.amount)} L${X(span)},${Y(total.forecast.low.amount)} Z`} fill="var(--info-soft)" />
        <path d={`M${X(nowX)},${Y(total.spent)} L${X(span)},${Y(total.forecast.high.amount)}`} stroke="var(--primary)" strokeDasharray="4 3" fill="none" />
        <path d={`M${X(nowX)},${Y(total.spent)} L${X(span)},${Y(total.forecast.low.amount)}`} stroke="var(--primary)" strokeDasharray="4 3" fill="none" />
        {credit && (
          <>
            <line x1={0} x2={W} y1={Y(credit.included)} y2={Y(credit.included)} stroke="var(--warning)" strokeDasharray="2 3" />
            <text x={4} y={Y(credit.included) - 4} fontSize="10" fill="var(--warning)">
              {credit.usedUpOn
                ? t("spend.creditUsed", { vendor: creditVendor!.name, amount: range(credit.included), date: day(credit.usedUpOn) })
                : t("spend.credit", { vendor: creditVendor!.name, amount: range(credit.included) })}
            </text>
          </>
        )}
        <path d={line} stroke="var(--primary)" strokeWidth="2" fill="none" strokeLinejoin="round" />
        <circle cx={X(nowX)} cy={Y(total.spent)} r="3" fill="var(--primary)" />
        <text x={X(nowX)} y={Y(total.spent) - 7} fontSize="10" textAnchor="middle" fill="var(--foreground)">
          {t("spend.soFar", { amount: dollars(total.spent) })}
        </text>
        <text x={W} y={Y(total.forecast.high.amount) - 5} fontSize="10" textAnchor="end" fill="var(--primary)">
          {t("spend.ifRule", { amount: range(total.forecast.high.amount), rule: total.forecast.high.rule })}
        </text>
        <text x={W} y={Y(total.forecast.low.amount) + 13} fontSize="10" textAnchor="end" fill="var(--primary)">
          {t("spend.ifRule", { amount: range(total.forecast.low.amount), rule: total.forecast.low.rule })}
        </text>
        <text x={0} y={H + 16} fontSize="10" fill="var(--muted-foreground)">
          {day(period.start)}
        </text>
        <text x={X(nowX)} y={H + 16} fontSize="10" textAnchor="middle" fill="var(--muted-foreground)">
          {t("spend.today")}
        </text>
        <text x={W} y={H + 16} fontSize="10" textAnchor="end" fill="var(--muted-foreground)">
          {t("spend.billDate", { date: day(period.end) })}
        </text>
      </svg>
      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="size-2 rounded-sm bg-primary" aria-hidden />
        {t("spend.runningLegend")}
      </p>
    </div>
  );
}

/** The billing period as a month grid: each day's spend, darker for more. */
function CalendarView({ report }: { report: SpendReport }) {
  const { t, locale } = useI18n();
  const day = useDay();
  const { period } = report;
  const n = daysBetween(period.start, period.end);
  const byDate = new Map(report.daily.map((d) => [d.date, d]));
  const max = Math.max(...report.daily.map((d) => d.total), 0.01);
  const first = new Date(`${period.start}T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7; // weeks start on Monday
  const weekday = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-US", { weekday: "short", timeZone: "UTC" });
  const cells = Array.from({ length: n }, (_, i) => new Date(first.getTime() + i * 86_400_000).toISOString().slice(0, 10));
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="text-[10px] text-muted-foreground">
            {weekday.format(new Date(Date.UTC(2024, 0, 1 + i)))}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {cells.map((date) => {
          const d = byDate.get(date);
          const future = date > period.today;
          const share = d ? d.total / max : 0;
          return (
            <div
              key={date}
              title={d ? `${day(date)} · ${dollars(d.total)}` : day(date)}
              className={cn("flex h-12 flex-col justify-between rounded-md border p-1 text-left", future && "border-dashed opacity-50", date === period.today && "border-foreground")}
              style={
                d
                  ? { background: `color-mix(in oklab, var(--primary) ${Math.round(8 + share * 60)}%, var(--background))`, color: share > 0.55 ? "var(--primary-foreground)" : undefined }
                  : undefined
              }
            >
              <span className="text-[10px]">{Number(date.slice(8))}</span>
              {d && <span className="text-[10px] font-medium tabular-nums">{dollars(d.total)}</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t("spend.calendarLegend")}</p>
    </div>
  );
}

function Legend({ report, average }: { report: SpendReport; average?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {report.vendors
        .filter((v) => v.connected && v.daily?.length)
        .map((v) => (
          <span key={v.id} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-sm" style={{ background: vendorColor(report.vendors, v.id) }} aria-hidden />
            {v.name}
          </span>
        ))}
      {average && (
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-muted-foreground" aria-hidden />
          {t("spend.averageLegend")}
        </span>
      )}
      {average && report.total.percentiles && (
        <>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 border-t border-dotted border-foreground/45" aria-hidden />
            {t("spend.p75Legend", { days: report.total.percentiles.days })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 border-t-2 border-dashed border-foreground/30" aria-hidden />
            {t("spend.p90Legend", { days: report.total.percentiles.days })}
          </span>
        </>
      )}
    </div>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <span className="block h-1.5 rounded-full bg-muted" aria-hidden>
      <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(1, value) * 100)}%`, background: color }} />
    </span>
  );
}

const amount = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Neon's usage for the period (org-brain #634): compute, storage and transfer. */
function Usage({ usage }: { usage: NonNullable<SpendVendor["usage"]> }) {
  const { t } = useI18n();
  return (
    <div className="mb-3">
      <h3 className="mb-1 text-xs font-medium">{t("spend.usage")}</h3>
      <ul className="space-y-0.5 text-xs text-muted-foreground tabular-nums">
        <li>{t("spend.computeHours", { n: amount(usage.computeHours) })}</li>
        <li>{t("spend.storage", { n: amount(usage.storageGbMonth) })}</li>
        <li>{t("spend.transfer", { n: amount(usage.transferGb), included: amount(usage.transferIncludedGbPerProject) })}</li>
      </ul>
    </div>
  );
}

/** Neon's spend by database project (org-brain #634), largest first. */
function VendorProjects({ projects, color }: { projects: NonNullable<SpendVendor["projects"]>; color: string }) {
  const { t } = useI18n();
  const sorted = [...projects].sort((a, b) => b.spent - a.spent);
  const max = Math.max(...sorted.map((p) => p.spent), 0.01);
  return (
    <div className="mb-3">
      <h3 className="mb-1 text-xs font-medium">{t("spend.byProject")}</h3>
      <ul className="space-y-1.5">
        {sorted.map((p) => (
          <li key={p.id} className="grid grid-cols-[1fr_1.2fr_64px] items-center gap-3 text-xs">
            <span className="min-w-0">
              <span className="block truncate">{p.name}</span>
              <span className="block text-muted-foreground tabular-nums">{t("spend.projectTransfer", { n: amount(p.transferGb) })}</span>
            </span>
            <Bar value={p.spent / max} color={color} />
            <span className="text-right tabular-nums">{dollars(p.spent)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Vendors({ report }: { report: SpendReport }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(report.vendors.find((v) => v.connected)?.id ?? null);
  return (
    <section aria-labelledby="spend-vendors">
      <h2 id="spend-vendors" className="mb-2 text-[15px] font-semibold">
        {t("spend.vendors")}
      </h2>
      <ul className="divide-y border-y">
        {report.vendors.map((v) => {
          const isOpen = open === v.id && v.connected;
          const services = new Map<string, number>();
          for (const d of v.daily ?? []) for (const [name, n] of Object.entries(d.byService ?? {})) services.set(name, (services.get(name) ?? 0) + n);
          const rows = [...services].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
          const max = Math.max(...rows.map(([, n]) => n), 0.01);
          return (
            <li key={v.id}>
              <button
                type="button"
                disabled={!v.connected}
                aria-expanded={v.connected ? isOpen : undefined}
                onClick={() => setOpen(isOpen ? null : v.id)}
                className="grid w-full grid-cols-[16px_1fr_1.4fr] items-center gap-3 py-3 text-left disabled:cursor-default sm:grid-cols-[16px_1fr_1.4fr_80px]"
              >
                {v.connected ? (
                  isOpen ? (
                    <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
                  ) : (
                    <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden />
                  )
                ) : (
                  <span />
                )}
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="size-2.5 shrink-0 rounded-sm" style={{ background: vendorColor(report.vendors, v.id) }} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{v.name}</span>
                    {v.connected && v.spent != null && (
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {dollars(v.spent)}
                        {v.estimated && <span className="ml-1.5 rounded bg-muted px-1 text-[10px]">{t("spend.estimated")}</span>}
                      </span>
                    )}
                  </span>
                </span>
                {v.connected ? (
                  <span className="min-w-0">
                    <Bar value={v.share ?? 0} color={vendorColor(report.vendors, v.id)} />
                    <span className="mt-1 block text-xs text-muted-foreground">{t("spend.share", { pct: Math.round((v.share ?? 0) * 100) })}</span>
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">{t("spend.notConnected")}</span>
                )}
                {v.connected && v.daily?.length ? (
                  <span className="hidden text-right text-xs text-muted-foreground tabular-nums sm:block">
                    {t("spend.perDay", { amount: dollars((v.spent ?? 0) / Math.max(1, v.daily.length)) })}
                  </span>
                ) : (
                  <span className="hidden sm:block" />
                )}
              </button>
              {isOpen && (
                <div className="mb-3 rounded-lg bg-surface p-4">
                  {v.usage && <Usage usage={v.usage} />}
                  {v.projects?.length ? <VendorProjects projects={v.projects} color={vendorColor(report.vendors, v.id)} /> : null}
                  {rows.length === 0 ? (
                    v.usage || v.projects?.length ? null : (
                      <p className="text-xs text-muted-foreground">{t("spend.noDrivers")}</p>
                    )
                  ) : (
                    <ul className="space-y-1.5">
                      {rows.map(([name, n]) => (
                        <li key={name} className="grid grid-cols-[1fr_1.2fr_64px] items-center gap-3 text-xs">
                          <span className="truncate">{name}</span>
                          <Bar value={n / max} color={vendorColor(report.vendors, v.id)} />
                          <span className="text-right tabular-nums">{dollars(n)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Changes({ report }: { report: SpendReport }) {
  const { t } = useI18n();
  const day = useDay();
  const [open, setOpen] = useState(false);
  const name = (id: string) => report.vendors.find((v) => v.id === id)?.name ?? id;
  return (
    <section>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex items-center gap-2 text-[15px] font-semibold">
        {open ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronRight className="size-3.5" aria-hidden />}
        {t("spend.changes")}
        <span className="rounded-full bg-muted px-2 text-xs font-normal text-muted-foreground">{report.changes.length}</span>
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5 pl-5.5">
          {report.changes.length === 0 && <li className="text-xs text-muted-foreground">{t("spend.noChanges")}</li>}
          {report.changes.map((c, i) => (
            <li key={i} className="grid grid-cols-[56px_1fr_auto] gap-3 text-xs">
              <span className="text-muted-foreground">{day(c.date)}</span>
              <span>
                {c.text} <span className="text-muted-foreground">· {name(c.vendorId)}</span>
              </span>
              {c.amount != null && <span className={cn("tabular-nums", c.amount < 0 ? "text-success" : "")}>{`${c.amount < 0 ? "−" : "+"}${dollars(Math.abs(c.amount))}`}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Sources({ report }: { report: SpendReport }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const name = (id: string) => report.vendors.find((v) => v.id === id)?.name ?? id;
  return (
    <section>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <Info className="size-3.5" aria-hidden />
        {t("spend.sources")}
      </button>
      {open && (
        <ul className="mt-2 space-y-1 pl-5 text-xs text-muted-foreground">
          {report.sources.map((s) => (
            <li key={s.vendorId}>
              <span className="text-foreground">{name(s.vendorId)}</span>: {s.source}
              {s.estimated && ` (${t("spend.estimated")})`}
            </li>
          ))}
          <li>{t("spend.forecastRules", { low: report.total.forecast.low.rule, high: report.total.forecast.high.rule })}</li>
        </ul>
      )}
    </section>
  );
}
