"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calculator, ChartColumn, Info, LayoutDashboard, Lock } from "lucide-react";
import type { CostBasis, CostReport } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { RANGES, sinceOf, type RangeKey } from "./format";

interface CostsValue {
  report: CostReport;
  range: RangeKey;
}

const CostsContext = createContext<CostsValue | null>(null);

export function useCosts() {
  const value = useContext(CostsContext);
  if (!value) throw new Error("useCosts must be used inside CostsShell");
  return value;
}

const PAGES = [
  { href: "/costs", key: "overview", Icon: LayoutDashboard },
  { href: "/costs/execution", key: "execution", Icon: ChartColumn },
  { href: "/costs/budget", key: "budget", Icon: Calculator },
] as const;

/**
 * The admin-only Costs area: its three pages, the time range they share, and
 * the note on where the figures come from. Real data only: when nothing is
 * recorded, every card shows an empty state, never sample numbers.
 */
export function CostsShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { session } = useSession();
  const pathname = usePathname();
  const isAdmin = session.capabilities.includes("org.manage");

  return (
    <div className="flex min-h-0 flex-1">
      <nav aria-label={t("costs.pagesLabel")} className="hidden w-56 shrink-0 border-r bg-background p-3 md:block">
        <p className="px-3 pt-2 pb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("costs.title")}</p>
        <ul className="space-y-1">
          {PAGES.map(({ href, key, Icon }) => {
            const active = pathname === href;
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-9 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    active && "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {t(`costs.pages.${key}`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto bg-surface outline-none">
        {isAdmin ? (
          <CostsData organizationId={session.organization.id}>{children}</CostsData>
        ) : (
          <div className="mx-auto max-w-5xl px-8 py-10">
            <EmptyState icon={Lock} title={t("costs.adminOnly")} hint={t("costs.adminOnlyHint")} className="rounded-xl border bg-card" />
          </div>
        )}
      </main>
    </div>
  );
}

function CostsData({ organizationId, children }: { organizationId: string; children: ReactNode }) {
  const { t } = useI18n();
  const services = useServices();
  const pathname = usePathname();
  const [range, setRange] = useState<RangeKey>("all");
  const since = useMemo(() => sinceOf(range), [range]);
  const { data, error, loading, reload } = useLive(() => services.costs.get(organizationId, since ? { since } : {}), [organizationId, since]);
  const page = PAGES.find((p) => p.href === pathname) ?? PAGES[0];

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t(`costs.pages.${page.key}`)}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t(`costs.subtitles.${page.key}`)}</p>
        </div>
        <Segmented label={t("costs.range.label")} value={range} options={RANGES.map((r) => ({ value: r, label: t(`costs.range.${r}`) }))} onChange={setRange} />
      </div>
      <MobilePages />
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={reload} className="mt-6 rounded-xl border bg-card" />
      ) : data ? (
        <CostsContext.Provider value={{ report: data, range }}>
          <Provenance report={data} />
          <div className="mt-6 space-y-6">{children}</div>
        </CostsContext.Provider>
      ) : null}
    </div>
  );
}

function MobilePages() {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <nav aria-label={t("costs.pagesLabel")} className="mt-4 flex gap-1 md:hidden">
      {PAGES.map(({ href, key }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted",
            pathname === href && "bg-accent text-accent-foreground",
          )}
        >
          {t(`costs.pages.${key}`)}
        </Link>
      ))}
    </nav>
  );
}

function Provenance({ report }: { report: CostReport }) {
  const { t, formatDateTime } = useI18n();
  return (
    <div className="mt-6 flex gap-3 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="space-y-1">
        <p className="font-medium text-foreground">
          {report.dataSince ? t("costs.provenance.recordingSince", { date: formatDateTime(report.dataSince) }) : t("costs.provenance.nothingRecorded")}
        </p>
        <p>{t("costs.provenance.modelOnly")}</p>
        {report.runsNotComplete > 0 && <p>{t("costs.provenance.completeOnly", { n: report.runsNotComplete })}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared pieces of the three pages
// ---------------------------------------------------------------------------

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex gap-0.5 rounded-lg border bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-7 rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
            o.value === value && "bg-background text-foreground shadow-sm",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Card({ title, description, badge, children, className }: { title: string; description?: string; badge?: ReactNode; children: ReactNode; className?: string }) {
  const id = `card-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id} className={cn("rounded-xl border bg-card p-5", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id={id} className="text-[15px] font-semibold">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

export function BasisBadge({ basis }: { basis: CostBasis }) {
  const { t } = useI18n();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            "inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium whitespace-nowrap",
            basis === "measured" ? "bg-info-soft text-accent-foreground" : "border border-dashed border-warning/60 bg-warning-soft text-warning",
          )}
        >
          {t(`costs.basis.${basis}`)}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{t(`costs.basis.${basis}Hint`)}</TooltipContent>
    </Tooltip>
  );
}

/** The series mark of an architecture: V1 blue, V2 amber. Always shown next to its name, so colour is never the only signal. */
export function ArchSwatch({ arch, className }: { arch: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-[3px]", arch === "v1-claude-routine" ? "bg-primary" : "bg-amber-500", className)} />;
}

export function Kpi({ label, value, hint, emphasis }: { label: string; value: string; hint?: string; emphasis?: boolean }) {
  return (
    <div className={cn("rounded-xl border bg-card p-4", emphasis && "border-success/40 bg-success-soft")}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn("mt-1.5 text-[28px] leading-8 font-semibold tracking-tight tabular-nums", emphasis && "text-success")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return <EmptyState icon={ChartColumn} title={title} hint={hint} className="rounded-lg border border-dashed bg-surface" />;
}

export function Th({ children, numeric }: { children: ReactNode; numeric?: boolean }) {
  return <th className={cn("border-b bg-muted/60 px-3 py-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase", numeric ? "text-right" : "text-left")}>{children}</th>;
}

export function Td({ children, numeric, strong, className }: { children: ReactNode; numeric?: boolean; strong?: boolean; className?: string }) {
  return <td className={cn("border-b px-3 py-2.5 text-sm", numeric && "text-right tabular-nums", strong ? "font-medium" : "text-muted-foreground", className)}>{children}</td>;
}
