"use client";

import { useMemo, useState } from "react";
import type { CostStep } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ArchSwatch, Card, Empty, Segmented, Td, Th, useCosts } from "./costs-shell";
import { archName } from "./overview";
import { ISO_STEPS, V1, V2, dollars, duration, isIsoStep, money, number, tokens, type KnownArchitecture } from "./format";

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

/** Steps of one architecture, summed per ISO stage in workflow order; agents with no stage come last. */
function rowsFor(steps: CostStep[], arch: KnownArchitecture): StepRow[] {
  const groups = new Map<string, CostStep[]>();
  for (const step of steps) {
    if (step.architecture !== arch || !step.projectKey) continue;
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

type View = KnownArchitecture | "both";

export function ExecutionAnalysis() {
  const { t } = useI18n();
  const { report } = useCosts();
  const [view, setView] = useState<View>(V2);
  const v1 = useMemo(() => rowsFor(report.steps, V1), [report.steps]);
  const v2 = useMemo(() => rowsFor(report.steps, V2), [report.steps]);
  const unattributedCalls = report.unattributed.reduce((sum, s) => sum + s.calls, 0);
  const unattributedCost = report.unattributed.reduce((sum, s) => sum + s.costUsd, 0);

  return (
    <Card
      title={t("costs.execution.title")}
      description={t("costs.execution.description")}
      badge={
        <Segmented<View>
          label={t("costs.arch.label")}
          value={view}
          onChange={setView}
          options={[
            { value: V1, label: t("costs.arch.v1") },
            { value: V2, label: t("costs.arch.v2") },
            { value: "both", label: t("costs.arch.sideBySide") },
          ]}
        />
      }
    >
      {view === "both" ? <SideBySide v1={v1} v2={v2} /> : <OneArchitecture arch={view} rows={view === V1 ? v1 : v2} />}
      {unattributedCalls > 0 && <p className="mt-3 text-xs text-muted-foreground">{t("costs.execution.unattributed", { n: unattributedCalls, cost: money(unattributedCost) })}</p>}
    </Card>
  );
}

function ShareBar({ value, max, arch, label }: { value: number; max: number; arch: string; label: string }) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full min-w-24 rounded-full bg-muted" role="img" aria-label={label}>
      <div className={cn("h-2 rounded-full", arch === V1 ? "bg-primary" : "bg-amber-500")} style={{ width: `${pct}%` }} />
    </div>
  );
}

function OneArchitecture({ arch, rows }: { arch: KnownArchitecture; rows: StepRow[] }) {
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
                    <ShareBar value={row.total} max={max} arch={arch} label={t("costs.execution.shareLabel", { pct, arch: archName(t, arch) })} />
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

function SideBySide({ v1, v2 }: { v1: StepRow[]; v2: StepRow[] }) {
  const { t } = useI18n();
  const keys = [...new Set([...v1, ...v2].map((r) => r.key))].sort((a, b) => {
    const o = (k: string) => (isIsoStep(k) ? ISO_STEPS.indexOf(k) : ISO_STEPS.length);
    return o(a) - o(b) || a.localeCompare(b);
  });
  if (keys.length === 0) return <Empty title={t("costs.execution.empty")} hint={t("costs.execution.emptyHint")} />;
  const max = Math.max(...v1.map((r) => r.mean), ...v2.map((r) => r.mean));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <Th>{t("costs.execution.step")}</Th>
            {[V1, V2].map((arch) => (
              <Th key={arch}>
                <span className="inline-flex items-center gap-1.5">
                  <ArchSwatch arch={arch} />
                  {archName(t, arch)} · {t("costs.execution.meanCost")}
                </span>
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const pair = [v1.find((r) => r.key === key), v2.find((r) => r.key === key)] as const;
            const named = pair[0] ?? pair[1];
            return (
              <tr key={key}>
                <Td strong>{named ? stepName(t, named) : key}</Td>
                {pair.map((row, i) => {
                  const arch = i === 0 ? V1 : V2;
                  return (
                    <Td key={arch}>
                      {row ? (
                        <span className="flex items-center gap-2">
                          <ShareBar value={row.mean} max={max} arch={arch} label={`${archName(t, arch)} ${dollars(row.mean)}`} />
                          <span className="w-20 text-right text-sm font-medium text-foreground tabular-nums">{dollars(row.mean)}</span>
                          <span className="w-10 text-right text-xs tabular-nums">n={row.runs}</span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </Td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
