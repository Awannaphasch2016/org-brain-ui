"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import type { InfraCostReport } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { ErrorState, LoadingState } from "@/components/common/states";
import { Card, Empty, Kpi, Td, Th, useCostsScope } from "./costs-shell";
import { dollars, sinceOf } from "./format";

/**
 * Infrastructure tab: this organization's allocated share of the Vercel bill,
 * from Org Brain (GET /web/orgs/:orgId/infra-costs). Real data only: without
 * Org Brain the tab says so and shows no figure.
 */
export function InfrastructureCosts() {
  const { t } = useI18n();
  const services = useServices();
  const { organizationId, range } = useCostsScope();
  const since = sinceOf(range);
  const infra = services.costs.infra;
  const { data, error, loading, reload } = useLive(
    () => (infra ? infra(organizationId, since ? { since } : {}) : Promise.resolve(null)),
    [infra, organizationId, since],
  );

  if (!infra) return <Empty title={t("costs.infra.notConnected")} hint={t("costs.infra.notConnectedHint")} />;
  if (loading && !data) return <LoadingState />;
  if (error && !data) return <ErrorState error={error} onRetry={reload} className="rounded-xl border bg-card" />;
  if (!data) return null;
  if (data.organization.id !== organizationId) return <ErrorState error={new Error(t("costs.mismatch"))} onRetry={reload} className="rounded-xl border bg-card" />;
  return <InfraReport report={data} />;
}

function InfraReport({ report }: { report: InfraCostReport }) {
  const { t, formatDateTime } = useI18n();
  const own = report.ownApps.reduce((sum, app) => sum + app.usd, 0);
  const shared = report.shared.reduce((sum, row) => sum + row.usd, 0);

  return (
    <>
      <div className="flex items-start gap-2.5 rounded-lg border bg-muted px-4 py-2.5 text-[13px] text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          {t("costs.infra.rule")} {t("costs.infra.source", { since: formatDateTime(report.periodStart), asOf: formatDateTime(report.asOf) })}
          {report.unattributed.vercelProjects > 0 && <> {t("costs.infra.unattributed", { n: report.unattributed.vercelProjects })}</>}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label={t("costs.infra.total")} value={dollars(report.totalUsd)} hint={t("costs.infra.totalHint")} />
        <Kpi label={t("costs.infra.ownApps")} value={dollars(own)} hint={t("costs.infra.ownAppsHint", { n: report.ownApps.length })} />
        <Kpi label={t("costs.infra.sharedPart")} value={dollars(shared)} hint={t("costs.infra.sharedPartHint")} />
        <Kpi
          label={t("costs.infra.rate")}
          value={report.fit ? `${dollars(report.fit.usdPerHour)}/h` : "—"}
          hint={report.fit ? t("costs.infra.rateHint", { since: formatDateTime(report.fit.since) }) : t("costs.infra.rateNone")}
        />
      </div>

      <Card title={t("costs.infra.daysTitle")} description={t("costs.infra.daysDescription")}>
        {report.days.length === 0 ? <Empty title={t("costs.infra.noDays")} hint={t("costs.infra.noDaysHint")} /> : <DayBars days={report.days} />}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t("costs.infra.appsTitle")} description={t("costs.infra.appsDescription")}>
          {report.ownApps.length === 0 ? (
            <Empty title={t("costs.infra.noApps")} />
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>{t("costs.infra.vercelProject")}</Th>
                  <Th numeric>{t("costs.infra.cost")}</Th>
                </tr>
              </thead>
              <tbody>
                {[...report.ownApps].sort((a, b) => b.usd - a.usd).map((app) => (
                  <tr key={app.vercelProject}>
                    <Td strong>{app.vercelProject}</Td>
                    <Td numeric strong>{dollars(app.usd)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card title={t("costs.infra.sharedTitle")} description={t("costs.infra.sharedDescription")}>
          {report.shared.length === 0 ? (
            <Empty title={t("costs.infra.noShared")} />
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>{t("costs.infra.vercelProject")}</Th>
                  <Th numeric>{t("costs.infra.pool")}</Th>
                  <Th numeric>{t("costs.infra.share")}</Th>
                  <Th numeric>{t("costs.infra.cost")}</Th>
                </tr>
              </thead>
              <tbody>
                {report.shared.map((row) => (
                  <tr key={row.vercelProject}>
                    <Td strong>{row.vercelProject}</Td>
                    <Td numeric>{dollars(row.poolUsd)}</Td>
                    <Td numeric>{`${row.sharePct}%`}</Td>
                    <Td numeric strong>{dollars(row.usd)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}

const H = 200;
const PAD = { top: 12, right: 8, bottom: 24, left: 48 };

/** One bar per billing day: one series, so one hue and no legend; hover shows the day and amount; a table carries the same figures for screen readers. */
function DayBars({ days }: { days: InfraCostReport["days"] }) {
  const { t, formatDateTime } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at the container's real width, so labels keep their size instead of scaling with a viewBox.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  // Measured before the first paint, so a narrow screen never sees the 720px default overflow.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = (width: number) => setW(Math.max(240, Math.round(width)));
    fit(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => fit(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const max = Math.max(...days.map((d) => d.usd), 0.01);
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / days.length;
  const barW = Math.max(2, Math.min(28, slot - 2));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const label = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  const every = Math.ceil(days.length / 8);
  const active = hover === null ? null : days[hover];

  return (
    <div ref={box} className="relative">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label={t("costs.infra.daysTitle")} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
              {dollars(v)}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = PAD.left + i * slot + (slot - barW) / 2;
          const h = Math.max(0, y(0) - y(d.usd));
          const r = Math.min(4, barW / 2, h);
          const yTop = y(0) - h;
          return (
            <g key={d.day}>
              {h > 0 && (
                <path
                  d={`M${x},${y(0)} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${y(0)} Z`}
                  className="fill-primary"
                />
              )}
              {i % every === 0 && (
                <text x={x + barW / 2} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                  {label(d.day)}
                </text>
              )}
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {active && hover !== null && (
        <div
          className="pointer-events-none absolute top-1 rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-sm"
          style={{ left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`, transform: "translateX(-50%)" }}
        >
          <p className="text-muted-foreground">{t("costs.infra.billingDay", { day: formatDateTime(active.day) })}</p>
          <p className="font-semibold tabular-nums">{dollars(active.usd)}</p>
        </div>
      )}
      <table className="sr-only">
        <caption>{t("costs.infra.daysTitle")}</caption>
        <thead>
          <tr>
            <th>{t("costs.infra.day")}</th>
            <th>{t("costs.infra.cost")}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{formatDateTime(d.day)}</td>
              <td>{dollars(d.usd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 1, 2 or 5 times a power of ten, at least the raw step. */
function niceStep(raw: number) {
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
}
