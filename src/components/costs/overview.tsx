"use client";

import { useState } from "react";
import { Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CostArchitectureStats } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { ArchSwatch, BasisBadge, Card, Empty, Kpi, Segmented, Td, Th, useCosts } from "./costs-shell";
import { ARCHITECTURES, V1, V2, architecturesOf, dollars, money, number } from "./format";

export function archName(t: TFunction, arch: string) {
  const parts = architecturesOf(arch);
  if (parts.length > 1) return t("costs.arch.both");
  return parts[0] === V1 ? t("costs.arch.v1") : parts[0] === V2 ? t("costs.arch.v2") : arch;
}

export function CostOverview() {
  const { t } = useI18n();
  const { report } = useCosts();
  const stats = new Map(report.architectures.map((row) => [row.architecture, row]));
  const total = report.runs.reduce((sum, run) => sum + run.costUsd, 0) + report.unattributed.reduce((sum, step) => sum + step.costUsd, 0);
  const complete = report.runs.filter((run) => run.status === "complete").length;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={t("costs.kpi.totalCost")} value={report.runs.length || report.unattributed.length ? dollars(total) : "—"} />
        <Kpi label={t("costs.kpi.runs")} value={number(report.runs.length)} hint={t("costs.kpi.runsHint", { n: complete })} />
        {ARCHITECTURES.map((arch) => {
          const row = stats.get(arch);
          return (
            <Kpi
              key={arch}
              label={t("costs.kpi.meanPerRun", { arch: archName(t, arch) })}
              value={row ? dollars(row.mean) : "—"}
              hint={row ? t("costs.kpi.completeRuns", { n: row.n }) : t("costs.kpi.noCompleteRuns")}
            />
          );
        })}
      </div>

      <Verdict v1={stats.get(V1)} v2={stats.get(V2)} />

      <Card title={t("costs.stats.title")} description={t("costs.stats.description")}>
        {report.architectures.length === 0 ? (
          <Empty title={t("costs.stats.empty")} hint={t("costs.stats.emptyHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>{t("costs.arch.label")}</Th>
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
                {report.architectures.map((row) => (
                  <tr key={row.architecture}>
                    <Td strong>
                      <span className="inline-flex items-center gap-2">
                        <ArchSwatch arch={row.architecture} />
                        {archName(t, row.architecture)}
                      </span>
                    </Td>
                    <Td numeric>{number(row.n)}</Td>
                    <Td numeric strong>{dollars(row.mean)}</Td>
                    <Td numeric>{dollars(row.median)}</Td>
                    <Td numeric>{dollars(row.sd)}</Td>
                    <Td numeric>{dollars(row.p90)}</Td>
                    <Td numeric>{dollars(row.p95)}</Td>
                    <Td numeric>{dollars(row.min)}</Td>
                    <Td numeric>{dollars(row.max)}</Td>
                    <Td>
                      <BasisBadge basis={row.basis} />
                    </Td>
                  </tr>
                ))}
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

function Verdict({ v1, v2 }: { v1?: CostArchitectureStats; v2?: CostArchitectureStats }) {
  const { t } = useI18n();
  let text = t("costs.verdict.notEnough");
  let caution: string | null = null;
  if (v1 && v2) {
    const n = v1.n + v2.n;
    const [lower, higher] = v1.mean <= v2.mean ? [v1, v2] : [v2, v1];
    if (Math.abs(v1.mean - v2.mean) < 0.005) text = t("costs.verdict.same", { a: money(v1.mean) });
    else if (v1.basis !== v2.basis) {
      // An estimate against a measurement is not like for like: no percentage.
      const [estimated, measured] = v1.basis === "estimated" ? [v1, v2] : [v2, v1];
      text = t("costs.verdict.mixedBasis", {
        lower: archName(t, lower.architecture),
        a: money(lower.mean),
        b: money(higher.mean),
        estimated: archName(t, estimated.architecture),
        measured: archName(t, measured.architecture),
      });
    } else {
      const [cheap, dear] = v1.mean < v2.mean ? [v1, v2] : [v2, v1];
      const pct = dear.mean > 0 ? Math.round(((dear.mean - cheap.mean) / dear.mean) * 100) : 0;
      text = t("costs.verdict.cheaper", { cheaper: archName(t, cheap.architecture), other: archName(t, dear.architecture), pct, a: money(cheap.mean), b: money(dear.mean) });
    }
    if (n < 10) caution = t("costs.verdict.fewRuns", { n });
  }
  return (
    <div className="flex gap-3 rounded-xl border bg-card px-5 py-4">
      <Scale className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("costs.verdict.title")}</p>
        <p className="mt-1 text-sm font-medium">{text}</p>
        {caution && <p className="mt-1 text-xs text-muted-foreground">{caution}</p>}
      </div>
    </div>
  );
}

const RUNS_PAGE = 20;
type RunSort = "newest" | "cost";

function Runs() {
  const { t, formatDateTime } = useI18n();
  const { report } = useCosts();
  const [sort, setSort] = useState<RunSort>("newest");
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
                <Th>{t("costs.runs.architecture")}</Th>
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
                  <Td>
                    <span className="inline-flex items-center gap-2">
                      {architecturesOf(run.architecture).map((a) => (
                        <ArchSwatch key={a} arch={a} />
                      ))}
                      {archName(t, run.architecture)}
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
