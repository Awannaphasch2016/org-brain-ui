"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { CostBasis, CostReport } from "@/domain/types";
import { useI18n } from "@/i18n";
import { BasisBadge, Card, Empty, Kpi, Segmented, Td, Th, useCosts } from "./costs-shell";
import { dollars, number } from "./format";

/** Spread of the cost of this organization's complete runs, from the runs themselves (all architectures together). */
export function completeRunStats(report: CostReport) {
  const costs = report.runs.filter((run) => run.status === "complete").map((run) => run.costUsd).sort((a, b) => a - b);
  if (costs.length === 0) return null;
  const n = costs.length;
  const mean = costs.reduce((a, b) => a + b, 0) / n;
  const q = (p: number) => {
    const pos = (n - 1) * p;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return costs[lo] + (costs[hi] - costs[lo]) * (pos - lo);
  };
  const sd = n > 1 ? Math.sqrt(costs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const basis: CostBasis = report.runs.some((run) => run.status === "complete" && run.basis === "estimated") ? "estimated" : "measured";
  return { n, mean, median: q(0.5), sd, p90: q(0.9), p95: q(0.95), min: costs[0], max: costs[n - 1], basis };
}

export function CostOverview() {
  const { t } = useI18n();
  const { report } = useCosts();
  const stats = completeRunStats(report);
  const total = report.runs.reduce((sum, run) => sum + run.costUsd, 0) + report.unattributed.reduce((sum, step) => sum + step.costUsd, 0);
  const complete = report.runs.filter((run) => run.status === "complete").length;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={t("costs.kpi.totalCost")} value={report.runs.length || report.unattributed.length ? dollars(total) : "—"} />
        <Kpi label={t("costs.kpi.runs")} value={number(report.runs.length)} hint={t("costs.kpi.runsHint", { n: complete })} />
        <Kpi label={t("costs.kpi.typical")} value={stats ? dollars(stats.median) : "—"} hint={stats ? t("costs.kpi.completeRuns", { n: stats.n }) : t("costs.kpi.noCompleteRuns")} />
        <Kpi label={t("costs.kpi.expensive")} value={stats ? dollars(stats.p90) : "—"} hint={stats ? t("costs.kpi.expensiveHint") : t("costs.kpi.noCompleteRuns")} />
      </div>

      <Card title={t("costs.stats.title")} description={t("costs.stats.description")}>
        {!stats ? (
          <Empty title={t("costs.stats.empty")} hint={t("costs.stats.emptyHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>{t("costs.stats.counted")}</Th>
                  <Th numeric>{t("costs.stats.n")}</Th>
                  <Th numeric>{t("costs.stats.mean")}</Th>
                  <Th numeric>{t("costs.stats.median")}</Th>
                  <Th numeric>{t("costs.stats.sd")}</Th>
                  <Th numeric>{t("costs.stats.p90")}</Th>
                  <Th numeric>{t("costs.stats.p95")}</Th>
                  <Th numeric>{t("costs.stats.min")}</Th>
                  <Th numeric>{t("costs.stats.max")}</Th>
                  <Th>{t("costs.stats.basis")}</Th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <Td strong>{t("costs.stats.all")}</Td>
                  <Td numeric>{number(stats.n)}</Td>
                  <Td numeric strong>{dollars(stats.mean)}</Td>
                  <Td numeric>{dollars(stats.median)}</Td>
                  <Td numeric>{dollars(stats.sd)}</Td>
                  <Td numeric>{dollars(stats.p90)}</Td>
                  <Td numeric>{dollars(stats.p95)}</Td>
                  <Td numeric>{dollars(stats.min)}</Td>
                  <Td numeric>{dollars(stats.max)}</Td>
                  <Td>
                    <BasisBadge basis={stats.basis} />
                  </Td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Runs />
        <People />
      </div>
    </>
  );
}

const RUNS_PAGE = 20;
type RunSort = "newest" | "cost";

function Runs() {
  const { t, formatDateTime } = useI18n();
  const { report } = useCosts();
  const [sort, setSort] = useState<RunSort>("cost");
  const [shown, setShown] = useState(RUNS_PAGE);
  const sorted = [...report.runs].sort((a, b) => (sort === "cost" ? b.costUsd - a.costUsd : 0) || b.startedAt.localeCompare(a.startedAt));
  const runs = sorted.slice(0, shown);
  const left = sorted.length - runs.length;
  return (
    <Card
      title={t("costs.runs.title")}
      description={t("costs.runs.description")}
      className="lg:col-span-2"
      badge={
        sorted.length > 1 ? (
          <Segmented<RunSort>
            label={t("costs.runs.sortLabel")}
            value={sort}
            onChange={setSort}
            options={[
              { value: "newest", label: t("costs.runs.sortNewest") },
              { value: "cost", label: t("costs.runs.sortCost") },
            ]}
          />
        ) : undefined
      }
    >
      {runs.length === 0 ? (
        <Empty title={t("costs.runs.empty")} hint={t("costs.runs.emptyHint")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>{t("costs.runs.project")}</Th>
                <Th>{t("costs.runs.status")}</Th>
                <Th numeric>{t("costs.runs.calls")}</Th>
                <Th numeric>{t("costs.runs.cost")}</Th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.projectKey}>
                  <Td strong>
                    <span className="block">{run.projectKey}</span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {run.userName ?? t("costs.runs.unknownPerson")} · <time dateTime={run.startedAt}>{formatDateTime(run.startedAt)}</time>
                    </span>
                  </Td>
                  <Td>{t(`costs.status.${run.status}`)}</Td>
                  <Td numeric>
                    {number(run.calls)}
                    {run.callsWithoutCost > 0 && <span className="block text-[11px] text-warning">{t("costs.runs.callsWithoutCost", { n: run.callsWithoutCost })}</span>}
                  </Td>
                  <Td numeric strong>
                    <span className="inline-flex items-center gap-2">
                      {dollars(run.costUsd)}
                      <BasisBadge basis={run.basis} />
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
          {sorted.length > RUNS_PAGE && (
            <div className="flex items-center justify-between gap-3 pt-3 text-xs text-muted-foreground">
              <span>{t("costs.runs.shown", { shown: runs.length, total: sorted.length })}</span>
              {left > 0 && (
                <Button variant="outline" size="sm" onClick={() => setShown((n) => n + RUNS_PAGE)}>
                  {t("costs.runs.showMore", { n: Math.min(RUNS_PAGE, left) })}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function People() {
  const { t } = useI18n();
  const { report } = useCosts();
  return (
    <Card title={t("costs.people.title")} description={t("costs.people.description")}>
      {report.users.length === 0 ? (
        <Empty title={t("costs.people.empty")} />
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <Th>{t("costs.people.person")}</Th>
              <Th numeric>{t("costs.people.runs")}</Th>
              <Th numeric>{t("costs.people.cost")}</Th>
            </tr>
          </thead>
          <tbody>
            {report.users.map((person) => (
              <tr key={person.userId ?? "unknown"}>
                <Td strong>{person.userName || t("costs.runs.unknownPerson")}</Td>
                <Td numeric>{number(person.runs)}</Td>
                <Td numeric strong>
                  {dollars(person.costUsd)}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
