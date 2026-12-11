"use client";

import { useId, useState } from "react";
import { useI18n } from "@/i18n";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArchSwatch, BasisBadge, Card, Empty, Segmented, useCosts } from "./costs-shell";
import { archName } from "./overview";
import { ARCHITECTURES, money, number } from "./format";

type Baseline = "mean" | "median" | "p90";

/**
 * How many complete ISO workflow runs a monthly model budget pays for, from
 * the recorded cost per complete run. No recorded runs, no answer: the
 * simulator never fills in a cost of its own.
 */
export function BudgetSimulator() {
  const { t } = useI18n();
  const { report } = useCosts();
  const budgetId = useId();
  const [budget, setBudget] = useState("500");
  const [baseline, setBaseline] = useState<Baseline>("p90");
  const amount = Number(budget);
  const valid = budget.trim() !== "" && Number.isFinite(amount) && amount > 0;
  const stats = new Map(report.architectures.map((row) => [row.architecture, row]));

  return (
    <Card title={t("costs.budget.title")} description={t("costs.budget.description")}>
      <div className="flex flex-wrap items-end gap-6">
        <div className="w-60 space-y-1.5">
          <Label htmlFor={budgetId}>{t("costs.budget.budgetLabel")}</Label>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">$</span>
            <Input
              id={budgetId}
              inputMode="decimal"
              value={budget}
              onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ""))}
              aria-invalid={!valid}
              aria-describedby={`${budgetId}-hint`}
              className="pl-6 tabular-nums"
            />
          </div>
          <p id={`${budgetId}-hint`} className={valid ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
            {valid ? t("costs.budget.budgetHint") : t("costs.budget.invalid")}
          </p>
        </div>
        <div className="space-y-1.5 pb-6">
          <p className="text-sm font-medium">{t("costs.budget.baselineLabel")}</p>
          <Segmented<Baseline>
            label={t("costs.budget.baselineLabel")}
            value={baseline}
            onChange={setBaseline}
            options={(["mean", "median", "p90"] as const).map((b) => ({ value: b, label: t(`costs.budget.baselines.${b}`) }))}
          />
        </div>
      </div>

      <div className="mt-2 grid gap-4 md:grid-cols-2">
        {ARCHITECTURES.map((arch) => {
          const row = stats.get(arch);
          const perRun = row ? row[baseline] : 0;
          return (
            <div key={arch} className="rounded-xl border p-4" aria-live="polite">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <ArchSwatch arch={arch} />
                {archName(t, arch)}
              </p>
              {!row ? (
                <div className="mt-3">
                  <Empty title={t("costs.budget.noStats")} hint={t("costs.budget.noStatsHint")} />
                </div>
              ) : (
                <>
                  <p className="mt-3 text-xs font-medium text-muted-foreground">{t("costs.budget.runsPerMonth")}</p>
                  <p className="mt-1 text-[28px] leading-8 font-semibold tracking-tight tabular-nums">{valid && perRun > 0 ? number(Math.floor(amount / perRun)) : "—"}</p>
                  <p className="mt-2 text-xs text-muted-foreground">{t("costs.budget.perRun", { baseline: t(`costs.budget.baselines.${baseline}`), cost: money(perRun) })}</p>
                  {baseline !== "mean" && valid && row.mean > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">{t("costs.budget.atMean", { cost: money(row.mean), runs: number(Math.floor(amount / row.mean)) })}</p>
                  )}
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    {t("costs.budget.basedOn", { n: row.n })}
                    <BasisBadge basis={row.basis} />
                  </p>
                </>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">{t("costs.budget.note")}</p>
    </Card>
  );
}
