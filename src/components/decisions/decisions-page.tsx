"use client";

import { useState } from "react";
import type { DecisionEntry, DecisionMark, DecisionType } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { isServiceError } from "@/services/errors";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { cn } from "@/lib/utils";

const TYPES: DecisionType[] = ["authority", "acceptance", "product", "method", "people", "resources", "recovery"];
const BANGKOK = "Asia/Bangkok";
const COLS = "md:grid-cols-[minmax(0,2.6fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,0.6fr)_minmax(0,1.6fr)]";

/**
 * Decisions (first release step 5, Figma "Karant.ai and WeWebPlus · all screens", Decisions frames):
 * the organization's decision log, newest first, grouped by Bangkok day. Read-only: nothing is
 * edited or deleted here. Organization admins only.
 */
export function DecisionsPage() {
  const { t } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const admin = session.capabilities.includes("org.manage");
  const orgId = session.organization.id;
  const { data, error, loading, reload } = useLive(() => (admin ? services.decisions.list(orgId) : Promise.resolve(null)), [admin, orgId]);
  const [type, setType] = useState<DecisionType | null>(null);

  const notAdmin = !admin || isServiceError(error, "permission");
  const notServed = isServiceError(error, "not_found");
  const decisions = (data?.decisions ?? []).filter((d) => !type || d.type === type);
  const days = groupByDay(decisions);

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-background outline-none">
      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-sans text-2xl font-semibold">{t("decisions.title")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("decisions.subtitle")}</p>
          </div>
          {!notAdmin && data ? (
            <div role="group" aria-label={t("decisions.filter")} className="flex flex-wrap gap-1.5">
              <Chip active={type === null} onClick={() => setType(null)}>
                {t("decisions.allTypes")}
              </Chip>
              {TYPES.map((k) => (
                <Chip key={k} active={type === k} onClick={() => setType(k)}>
                  {t(`decisions.type.${k}`)}
                </Chip>
              ))}
            </div>
          ) : null}
        </div>

        {notAdmin ? (
          <EmptyState title={t("decisions.adminsOnly")} className="mt-6 rounded-xl border bg-surface" />
        ) : loading ? (
          <LoadingState />
        ) : notServed ? (
          <EmptyState title={t("decisions.notAvailable")} hint={t("decisions.notAvailableHint")} className="mt-6 rounded-xl border bg-surface" />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={reload} />
        ) : decisions.length === 0 ? (
          <EmptyState title={type ? t("decisions.noneOfType") : t("decisions.none")} className="mt-6 rounded-xl border bg-surface" />
        ) : (
          <>
            <div className={cn("mt-6 hidden gap-4 border-b-2 border-foreground/80 px-4 pb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase md:grid", COLS)}>
              <span>{t("decisions.col.decision")}</span>
              <span>{t("decisions.col.type")}</span>
              <span>{t("decisions.col.scope")}</span>
              <span>{t("decisions.col.by")}</span>
              <span>{t("decisions.col.effect")}</span>
            </div>
            {days.map(([day, rows]) => (
              <section key={day} aria-label={dayLabel(day, t)} className="border-b-2 border-foreground/80 last:border-b-0">
                <h2 className="border-b px-1 py-3 text-sm font-semibold">{dayLabel(day, t)}</h2>
                <ul>
                  {rows.map((d) => (
                    <DecisionRow key={d.id} d={d} />
                  ))}
                </ul>
              </section>
            ))}
            <Legend />
          </>
        )}
      </div>
    </main>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors",
        active ? "border-foreground bg-foreground text-background" : "bg-surface text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function DecisionRow({ d }: { d: DecisionEntry }) {
  const { t, locale } = useI18n();
  const gone = d.mark === "no-longer-holds";
  return (
    <li className={cn("grid gap-1 border-b px-1 py-3 text-sm last:border-b-0 md:gap-4", COLS)}>
      <span className={cn("flex items-start gap-3", gone ? "text-muted-foreground" : "font-medium")}>
        <DecisionDot mark={d.mark} />
        <span>{d.text}</span>
      </span>
      <span>
        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{t(`decisions.type.${d.type}`)}</span>
      </span>
      <span className="text-[13px]">
        {d.scope.kind === "new-projects" ? (
          <span className="rounded bg-foreground px-1.5 py-0.5 text-[11px] text-background">{t("decisions.scope.newProjects")}</span>
        ) : d.scope.kind === "organization" ? (
          t("decisions.scope.organization")
        ) : (
          (d.scope.name ?? d.scope.projectKey ?? "—")
        )}
      </span>
      <span className="text-[13px]">{byLabel(d, t)}</span>
      <span className="text-[13px] text-muted-foreground md:text-foreground">{effectLabel(d, t, locale)}</span>
    </li>
  );
}

export function DecisionDot({ mark }: { mark: DecisionMark }) {
  const { t } = useI18n();
  const label = t(`decisions.mark.${mark}`);
  if (mark === "holds") return <span role="img" aria-label={label} className="mt-1.5 size-2 shrink-0 rounded-full bg-success" />;
  if (mark === "did-not-take") return <span role="img" aria-label={label} className="mt-1.5 size-2 shrink-0 rounded-full bg-destructive" />;
  return <span role="img" aria-label={label} className="mt-1.5 size-2 shrink-0 rounded-full border border-muted-foreground/60" />;
}

function Legend() {
  const { t } = useI18n();
  return (
    <p className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
      {(["holds", "did-not-take", "no-longer-holds"] as const).map((m) => (
        <span key={m} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2 rounded-full", m === "holds" ? "bg-success" : m === "did-not-take" ? "bg-destructive" : "border border-muted-foreground/60")} />
          {t(`decisions.mark.${m}`)}
        </span>
      ))}
    </p>
  );
}

function groupByDay(decisions: DecisionEntry[]): [string, DecisionEntry[]][] {
  const out: [string, DecisionEntry[]][] = [];
  for (const d of decisions) {
    const last = out[out.length - 1];
    if (last && last[0] === d.day) last[1].push(d);
    else out.push([d.day, [d]]);
  }
  return out;
}

const bangkokDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: BANGKOK, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

/** "Yesterday · Wednesday 16 December"; days are Bangkok days, as Org Brain sends them. */
function dayLabel(day: string, t: TFunction): string {
  const [y, m, dd] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, dd, 5));
  const today = bangkokDay(new Date());
  const [ty, tm, td] = today.split("-").map(Number);
  const diff = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(y, m - 1, dd)) / 86400e3);
  const long = t("decisions.dayFormat", {
    weekday: new Intl.DateTimeFormat(t("decisions.intlLocale"), { weekday: "long", timeZone: BANGKOK }).format(date),
    date: new Intl.DateTimeFormat(t("decisions.intlLocale"), { day: "numeric", month: "long", timeZone: BANGKOK }).format(date),
  });
  const rel = diff === 0 ? t("decisions.today") : diff === 1 ? t("decisions.yesterday") : diff > 1 && diff < 7 ? t("decisions.daysAgo", { n: diff }) : null;
  return rel ? `${rel} · ${long}` : long;
}

function byLabel(d: DecisionEntry, t: TFunction): string {
  if (d.by.kind === "you") return t("decisions.by.you");
  if (d.by.kind === "claude-code") return d.by.name ?? t("decisions.by.claudeCode");
  return d.by.name ?? t(d.by.kind === "delegate-agent" ? "decisions.by.delegateAgent" : "decisions.by.person");
}

/** "Used 4 times · 1 sent back · last used 16 Dec 17:24"; a decision that is not an authority has no count. */
function effectLabel(d: DecisionEntry, t: TFunction, locale: string): string {
  const e = d.effect;
  if (!e) return d.withoutYou ? t("decisions.effect.withoutYou") : "—";
  if (e.used === 0) return t("decisions.effect.never");
  const parts = [e.used === 1 ? t("decisions.effect.usedOnce") : t("decisions.effect.used", { n: e.used })];
  if (e.sentBack) parts.push(t("decisions.effect.sentBack", { n: e.sentBack }));
  if (e.rejected) parts.push(t("decisions.effect.rejected", { n: e.rejected }));
  if (e.lastUsedAt) {
    const when = new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: BANGKOK })
      .format(new Date(e.lastUsedAt))
      .replace(",", "");
    parts.push(t("decisions.effect.lastUsed", { when }));
  }
  return parts.join(" · ");
}
