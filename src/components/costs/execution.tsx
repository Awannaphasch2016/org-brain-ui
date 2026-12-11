"use client";

import { useMemo, useState } from "react";
import type { CostStep } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Card, Empty, Td, Th, useCosts } from "./costs-shell";
import { ISO_STEPS, dollars, duration, isIsoStep, money, number, tokens } from "./format";

interface StepRow {
  key: string;
  stage: string;
  agent: string;
  runs: number;
  total: number;
  mean: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  revisions: number;
  failed: number;
}

/** This organization's steps, summed per ISO stage in workflow order; agents with no stage come last. */
function rowsFor(steps: CostStep[]): StepRow[] {
  const groups = new Map<string, CostStep[]>();
  for (const step of steps) {
    if (!step.projectKey) continue;
    const key = isIsoStep(step.stage) ? step.stage : `other:${step.agent}`;
    groups.set(key, [...(groups.get(key) ?? []), step]);
  }
  const order = (key: string) => (isIsoStep(key) ? ISO_STEPS.indexOf(key) : ISO_STEPS.length);
  return [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([key, list]) => {
      const projects = new Set(list.map((s) => s.projectKey));
      // A stage's revisions are counted once per project, not once per call group.
      const revisions = [...projects].reduce((sum, p) => sum + Math.max(0, ...list.filter((s) => s.projectKey === p).map((s) => s.revisions)), 0);
      const total = list.reduce((sum, s) => sum + s.costUsd, 0);
      return {
        key,
        stage: list[0].stage,
        agent: list[0].agent,
        runs: projects.size,
        total,
        mean: total / projects.size,
        calls: list.reduce((sum, s) => sum + s.calls, 0),
        inputTokens: list.reduce((sum, s) => sum + s.inputTokens, 0),
        outputTokens: list.reduce((sum, s) => sum + s.outputTokens, 0),
        durationMs: list.reduce((sum, s) => sum + s.durationMs, 0),
        revisions,
        failed: list.reduce((sum, s) => sum + s.failedCalls, 0),
      };
    });
}

function stepName(t: TFunction, row: { key: string; agent: string }) {
  return isIsoStep(row.key) ? t(`costs.steps.${row.key}`) : t("costs.execution.otherStep", { agent: row.agent });
}

export function ExecutionAnalysis() {
  const { t } = useI18n();
  const { report } = useCosts();
  const rows = useMemo(() => rowsFor(report.steps), [report.steps]);
  const unattributedCalls = report.unattributed.reduce((sum, s) => sum + s.calls, 0);
  const unattributedCost = report.unattributed.reduce((sum, s) => sum + s.costUsd, 0);

  return (
    <Card title={t("costs.execution.title")} description={t("costs.execution.description")}>
      <StepsTable rows={rows} />
      {unattributedCalls > 0 && <p className="mt-3 text-xs text-muted-foreground">{t("costs.execution.unattributed", { n: unattributedCalls, cost: money(unattributedCost) })}</p>}
    </Card>
  );
}

function ShareBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full min-w-24 rounded-full bg-muted" role="img" aria-label={label}>
      <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

function StepsTable({ rows }: { rows: StepRow[] }) {
  const { t } = useI18n();
  const [details, setDetails] = useState(false);
  if (rows.length === 0) return <Empty title={t("costs.execution.empty")} hint={t("costs.execution.emptyHint")} />;
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <div className="overflow-x-auto">
      <div className="flex justify-end pb-2">
        <Button variant="outline" size="sm" aria-expanded={details} onClick={() => setDetails((d) => !d)}>
          {t(details ? "costs.execution.hideDetails" : "costs.execution.showDetails")}
        </Button>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <Th>{t("costs.execution.step")}</Th>
            <Th numeric>{t("costs.execution.runs")}</Th>
            <Th numeric>{t("costs.execution.meanCost")}</Th>
            <Th numeric>{t("costs.execution.totalCost")}</Th>
            <Th>{t("costs.execution.share")}</Th>
            {details && (
              <>
                <Th numeric>{t("costs.execution.calls")}</Th>
                <Th numeric>{t("costs.execution.tokens")}</Th>
                <Th numeric>{t("costs.execution.duration")}</Th>
                <Th numeric>{t("costs.execution.revisions")}</Th>
                <Th numeric>{t("costs.execution.failed")}</Th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const pct = total > 0 ? Math.round((row.total / total) * 100) : 0;
            return (
              <tr key={row.key}>
                <Td strong>{stepName(t, row)}</Td>
                <Td numeric>{number(row.runs)}</Td>
                <Td numeric strong>{dollars(row.mean)}</Td>
                <Td numeric>{dollars(row.total)}</Td>
                <Td>
                  <span className="flex items-center gap-2">
                    <ShareBar value={row.total} max={max} label={t("costs.execution.shareLabel", { pct })} />
                    <span className="w-9 text-right text-xs tabular-nums">{pct}%</span>
                  </span>
                </Td>
                {details && (
                  <>
                    <Td numeric>{number(row.calls)}</Td>
                    <Td numeric>
                      {tokens(row.inputTokens)} / {tokens(row.outputTokens)}
                    </Td>
                    <Td numeric>{duration(row.durationMs)}</Td>
                    <Td numeric>{number(row.revisions)}</Td>
                    <Td numeric className={row.failed > 0 ? "text-destructive" : undefined}>
                      {number(row.failed)}
                    </Td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
