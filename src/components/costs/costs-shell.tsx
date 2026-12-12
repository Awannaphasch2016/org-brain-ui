"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartColumn, Info, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

/** The organization and range every tab shares; tabs with their own data (Infrastructure) need only this. */
const ScopeContext = createContext<{ organizationId: string; range: RangeKey } | null>(null);

export function useCostsScope() {
  const value = useContext(ScopeContext);
  if (!value) throw new Error("useCostsScope must be used inside CostsShell");
  return value;
}

export function useCosts() {
  const value = useContext(CostsContext);
  if (!value) throw new Error("useCosts must be used inside CostsShell");
  return value;
}

const PAGES = [
  { href: "/costs", key: "overview" },
  { href: "/costs/execution", key: "execution" },
  { href: "/costs/budget", key: "budget" },
  { href: "/costs/infrastructure", key: "infrastructure" },
] as const;

/** Tabs whose figures are not model costs: they bring their own note instead of the model-cost one. */
const OWN_NOTE = ["/costs/infrastructure"];

/**
 * The admin-only Costs page of the signed-in organization: one page with
 * three tabs (Overview, By step, Budget) in the normal app shell, the time
 * range they share, and a one-line note on what is counted. The server
 * refuses anyone who is not an admin of the organization; the page only
 * mirrors that check so a member sees why instead of an error.
 */
export function CostsShell({ children }: { children: ReactNode }) {
  const services = useServices();
  return (
    <main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto bg-surface outline-none">
      {services.costs.scope ? <LiveScope>{children}</LiveScope> : <SessionScope>{children}</SessionScope>}
    </main>
  );
}

/** Organization and admin check from the app session (mock, or the whole app on http). */
function SessionScope({ children }: { children: ReactNode }) {
  const { session } = useSession();
  return (
    <CostsGate organizationId={session.organization.id} organizationName={session.organization.name} canView={session.capabilities.includes("org.manage")}>
      {children}
    </CostsGate>
  );
}

/** Where the Costs page remembers which organization was chosen, for people in more than one. */
const CHOSEN_ORG = "wewebplus.costs.org";
/** The organization chosen in the account menu (http adapter). */
const APP_ORG = "wewebplus.org";

/** Only costs come from Org Brain: ask it which organization, and whether this user is its admin. */
function LiveScope({ children }: { children: ReactNode }) {
  const services = useServices();
  // The organization chosen in the account menu (real data, #102) wins; else the one last chosen here.
  const [chosen, setChosen] = useState<string | null>(() =>
    typeof window === "undefined" ? null : (window.localStorage.getItem(APP_ORG) ?? window.localStorage.getItem(CHOSEN_ORG)),
  );
  const { data, error, loading, reload } = useLive(() => services.costs.scope!(chosen ?? undefined), [chosen]);
  const choose = (organizationId: string) => {
    window.localStorage.setItem(CHOSEN_ORG, organizationId);
    if (window.localStorage.getItem(APP_ORG)) window.localStorage.setItem(APP_ORG, organizationId);
    setChosen(organizationId);
  };
  if (loading && !data) return <LoadingState />;
  if (!data) return <div className="mx-auto max-w-6xl px-8 py-10"><ErrorState error={error} onRetry={reload} /></div>;
  return (
    <CostsGate organizationId={data.organizationId} organizationName={data.organizationName} canView={data.canView} organizations={data.organizations} onOrganization={choose}>
      {children}
    </CostsGate>
  );
}

type OrgChoice = { organizations?: { id: string; name: string }[]; onOrganization?: (organizationId: string) => void };

function CostsGate({ organizationId, organizationName, canView, organizations, onOrganization, children }: { organizationId: string; organizationName: string; canView: boolean; children: ReactNode } & OrgChoice) {
  const { t } = useI18n();
  return canView ? (
    // Keyed by organization: switching organization starts from nothing, so no figure of the previous one stays on screen.
    <CostsData key={organizationId} organizationId={organizationId} organizationName={organizationName} organizations={organizations} onOrganization={onOrganization}>
      {children}
    </CostsData>
  ) : (
    <div className="mx-auto max-w-6xl px-8 py-10">
      <div className="rounded-xl border bg-card px-6 py-10 text-center">
        <Lock className="mx-auto size-6 text-muted-foreground" aria-hidden />
        <h1 className="mt-3 text-lg font-semibold">{t("costs.adminOnly")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("costs.adminOnlyHint", { org: organizationName })}</p>
        <OrganizationPicker organizationId={organizationId} organizations={organizations} onOrganization={onOrganization} className="mx-auto mt-4" />
        <Button asChild variant="outline" className="mt-5">
          <Link href="/">{t("costs.backHome")}</Link>
        </Button>
      </div>
    </div>
  );
}

/** Shown only to someone in more than one organization: which organization's costs to see. */
function OrganizationPicker({ organizationId, organizations, onOrganization, className }: { organizationId: string; className?: string } & OrgChoice) {
  const { t } = useI18n();
  if (!organizations || organizations.length < 2 || !onOrganization) return null;
  return (
    <Select value={organizationId} onValueChange={onOrganization}>
      <SelectTrigger aria-label={t("costs.organization")} className={cn("w-56", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {organizations.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function CostsData({ organizationId, organizationName, organizations, onOrganization, children }: { organizationId: string; organizationName: string; children: ReactNode } & OrgChoice) {
  const { t } = useI18n();
  const services = useServices();
  const pathname = usePathname();
  const [range, setRange] = useState<RangeKey>("all");
  const since = useMemo(() => sinceOf(range), [range]);
  // Tabs with their own data (Infrastructure) don't need the model-cost report: don't ask for it there.
  const ownData = OWN_NOTE.includes(pathname);
  const { data, error, loading, reload } = useLive(
    () => (ownData ? Promise.resolve(undefined) : services.costs.get(organizationId, since ? { since } : {})),
    [organizationId, since, ownData],
  );
  // Defence in depth: never show a report that is not for the organization asked about.
  const foreign = data !== undefined && data.organization.id !== organizationId;

  return (
    <div className="mx-auto max-w-6xl px-8 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("costs.title")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("costs.subtitle", { org: organizationName })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <OrganizationPicker organizationId={organizationId} organizations={organizations} onOrganization={onOrganization} />
          <Segmented label={t("costs.range.label")} value={range} options={RANGES.map((r) => ({ value: r, label: t(`costs.range.${r}`) }))} onChange={setRange} />
        </div>
      </div>
      <Tabs />
      {ownData ? (
        <ScopeContext.Provider value={{ organizationId, range }}>
          <div className="mt-6 space-y-6">{children}</div>
        </ScopeContext.Provider>
      ) : foreign ? (
        <ErrorState error={new Error(t("costs.mismatch"))} onRetry={reload} className="mt-6 rounded-xl border bg-card" />
      ) : loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={reload} className="mt-6 rounded-xl border bg-card" />
      ) : data ? (
        <CostsContext.Provider value={{ report: data, range }}>
          {!OWN_NOTE.includes(pathname) && <Provenance report={data} />}
          <div className="mt-6 space-y-6">{children}</div>
        </CostsContext.Provider>
      ) : null}
    </div>
  );
}

function Tabs() {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <nav aria-label={t("costs.pagesLabel")} className="mt-6 flex gap-6 border-b">
      {PAGES.map(({ href, key }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 border-transparent px-1 pt-1 pb-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
              active && "border-primary text-foreground",
            )}
          >
            {t(`costs.pages.${key}`)}
          </Link>
        );
      })}
    </nav>
  );
}

function Provenance({ report }: { report: CostReport }) {
  const { t, formatDateTime } = useI18n();
  return (
    <div className="mt-6 flex items-start gap-2.5 rounded-lg border bg-muted px-4 py-2.5 text-[13px] text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        {report.dataSince ? t("costs.provenance.recordingSince", { date: formatDateTime(report.dataSince) }) : t("costs.provenance.nothingRecorded")}
        {report.runsNotComplete > 0 && <> {t("costs.provenance.completeShort", { n: report.runsNotComplete })}</>}
      </p>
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
