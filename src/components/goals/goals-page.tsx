"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import type { EvidenceState, Goal, GoalEvidence, GoalJudgment } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { isServiceError } from "@/services/errors";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { everyWhileVisible } from "@/lib/visible-interval";

/** Evidence arrives from the agent bus; a minute is soon enough. */
const REFRESH_MS = 60_000;

/**
 * A piece of evidence waits on the owner once something was produced for it, or when it is the
 * owner's own judgment. The page is for platform owners only, so "you" is the owner.
 */
const waitsOnYou = (e: GoalEvidence) => e.state === "produced" || (e.type === "human_judgment" && e.state === "nothing_yet");

/**
 * Goals (first release step 4, Figma "Karant.ai and WeWebPlus · all screens", Goals frames):
 * the company's goals on the left, the selected goal's evidence on the right, and the owner's
 * judgment recorded in place. Platform owners only.
 */
export function GoalsPage() {
  const { t } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const owner = session.capabilities.includes("report.read");
  const { data, error, loading, reload } = useLive(
    () => (owner ? services.goals.list() : Promise.resolve(null)),
    [owner],
    (onChange) => everyWhileVisible(onChange, REFRESH_MS),
  );
  // Home links to one goal with ?goal=<key> (first release step 6).
  const [selectedKey, setSelectedKey] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("goal")));
  // Judgments made here show at once; the next reload brings Org Brain's own record.
  const [judged, setJudged] = useState<Record<string, GoalJudgment>>({});

  const goals = (data?.goals ?? []).map((goal) => withJudgments(goal, judged));
  const selected = goals.find((g) => g.key === selectedKey) ?? goals.find((g) => g.evidence.some(waitsOnYou)) ?? goals[0] ?? null;
  const notOwner = !owner || (isServiceError(error) && error.code === "permission");
  const notServed = isServiceError(error) && error.code === "not_found";

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-background outline-none">
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-8 lg:grid-cols-[300px_minmax(0,1fr)] lg:px-8">
        <section aria-labelledby="goals-title">
          <h1 id="goals-title" className="font-sans text-lg font-semibold">
            {t("goals.title")}
          </h1>
          {notOwner ? (
            <EmptyState title={t("goals.ownersOnly")} className="mt-4 rounded-xl border bg-surface" />
          ) : loading ? (
            <LoadingState />
          ) : notServed ? (
            <EmptyState title={t("goals.notAvailable")} hint={t("goals.notAvailableHint")} className="mt-4 rounded-xl border bg-surface" />
          ) : error && !data ? (
            <ErrorState error={error} onRetry={reload} />
          ) : goals.length === 0 ? (
            <EmptyState title={t("goals.none")} className="mt-4 rounded-xl border bg-surface" />
          ) : (
            <>
              {data && !data.busConnected ? <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">{t("goals.busDown")}</p> : null}
              <GoalList goals={goals} selected={selected} onSelect={setSelectedKey} />
            </>
          )}
        </section>
        {selected && !notOwner ? (
          <GoalDetail key={selected.key} goal={selected} onJudged={(position, judgment) => {
            // Stay on this goal: once nothing in it waits, the default choice would move on.
            setSelectedKey(selected.key);
            setJudged((j) => ({ ...j, [`${selected.key}:${position}`]: judgment }));
          }} />
        ) : null}
      </div>
    </main>
  );
}

/** Applies judgments sent from this page until Org Brain's list carries them. */
function withJudgments(goal: Goal, judged: Record<string, GoalJudgment>): Goal {
  const evidence = goal.evidence.map((e) => {
    const j = judged[`${goal.key}:${e.position}`];
    return j && !e.judgment ? { ...e, judgment: j, state: j.verdict } : e;
  });
  return { ...goal, evidence, verified: evidence.filter((e) => e.state === "verified").length };
}

export function Marks({ evidence, className }: { evidence: GoalEvidence[]; className?: string }) {
  return (
    <span aria-hidden className={cn("flex items-center gap-1", className)}>
      {evidence.map((e) => (
        <Mark key={e.position} state={e.state} />
      ))}
    </span>
  );
}

/** nothing_yet: empty; produced: half; verified: full; rejected: full, in the danger colour. */
export function Mark({ state }: { state: EvidenceState }) {
  if (state === "produced") return <span className="size-2.5 rounded-full border border-success bg-[linear-gradient(90deg,var(--success)_50%,transparent_50%)]" />;
  if (state === "verified") return <span className="size-2.5 rounded-full bg-success" />;
  if (state === "rejected") return <span className="size-2.5 rounded-full bg-destructive" />;
  return <span className="size-2.5 rounded-full border border-muted-foreground/60" />;
}

export function KindChip({ kind }: { kind: Goal["kind"] }) {
  const { t } = useI18n();
  return <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{t(`goals.kind.${kind}`)}</span>;
}

function GoalList({ goals, selected, onSelect }: { goals: Goal[]; selected: Goal | null; onSelect: (key: string) => void }) {
  const { t } = useI18n();
  return (
    <ol className="mt-3 border-t-[length:var(--rule-weight)] border-rule">
      {goals.map((goal) => {
        const active = goal.key === selected?.key;
        const needsYou = goal.evidence.some(waitsOnYou);
        return (
          <li key={goal.key} className="border-b">
            <button
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => onSelect(goal.key)}
              className={cn("w-full px-2.5 py-3 text-left hover:bg-muted/60 focus-visible:outline-offset-[-2px]", active && "bg-accent/60 hover:bg-accent/60")}
              data-testid={`goal-${goal.key}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className={cn("text-xl font-medium tabular-nums", active && "text-primary")}>{goal.number}</span>
                  <KindChip kind={goal.kind} />
                </span>
                {needsYou ? (
                  <span className="flex items-center gap-1.5 text-[11px]">
                    <span aria-hidden className="size-1.5 rounded-full bg-attention" />
                    {t("goals.needsYou")}
                  </span>
                ) : null}
              </span>
              <span className="mt-1 block text-sm font-medium">{goal.name}</span>
              <span className="mt-1.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                <Marks evidence={goal.evidence} />
                {t("goals.ofVerified", { n: goal.verified, total: goal.total })}
              </span>
              <span className="mt-1 block text-[11px] text-muted-foreground">{goal.deadline ?? t("goals.noDeadline")}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function GoalDetail({ goal, onJudged }: { goal: Goal; onJudged: (position: number, judgment: GoalJudgment) => void }) {
  const { t } = useI18n();
  const produced = goal.evidence.filter((e) => e.state === "produced").length;
  const waiting = goal.evidence.filter(waitsOnYou).length;
  return (
    <section aria-labelledby="goal-name" className="min-w-0">
      <p className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-primary">{t("goals.goalN", { n: goal.number })}</span>
        <KindChip kind={goal.kind} />
        <span className="text-muted-foreground">{goal.deadline ?? t("goals.noDeadline")}</span>
      </p>
      <h2 id="goal-name" className="mt-2 font-heading text-3xl font-medium tracking-tight">
        {goal.name}
      </h2>
      <dl className="mt-2 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
        <Stat value={goal.verified} suffix={t("goals.of", { total: goal.total })} label={t("goals.verified")} mark="verified" />
        <Stat value={produced} label={t("goals.producedNotChecked")} mark="produced" />
        <Stat value={waiting} label={t("goals.waitsOnYou")} tone="text-attention" />
      </dl>

      <h3 className="mt-8 text-base font-semibold">
        {t("goals.evidenceRequired")} <span className="font-normal text-muted-foreground">{goal.evidence.length}</span>
      </h3>
      <div className="mt-3 overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-surface text-left text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2.5 font-medium">#</th>
              <th className="px-3 py-2.5 font-medium">{t("goals.col.evidence")}</th>
              <th className="px-3 py-2.5 font-medium">{t("goals.col.type")}</th>
              <th className="px-3 py-2.5 font-medium">{t("goals.col.producedBy")}</th>
              <th className="px-3 py-2.5 font-medium whitespace-nowrap">{t("goals.col.checkedBy")}</th>
              <th className="w-64 px-3 py-2.5 font-medium">{t("goals.col.state")}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {goal.evidence.map((e) => (
              <EvidenceRow key={e.position} goal={goal} evidence={e} onJudged={(j) => onJudged(e.position, j)} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Stat({ value, suffix, label, mark, tone }: { value: number; suffix?: string; label: string; mark?: EvidenceState; tone?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dd className={cn("text-2xl font-medium tabular-nums", tone ?? (value > 0 ? "text-success" : "text-muted-foreground"))}>{value}</dd>
      {suffix ? <span className="text-muted-foreground">{suffix}</span> : null}
      <dt className="flex items-center gap-1.5">
        {mark ? <Mark state={mark} /> : <span aria-hidden className="size-2 rounded-full bg-attention" />}
        {label}
      </dt>
    </div>
  );
}

const who = (t: TFunction, name: string | null) => (!name ? "—" : name === "owner" ? t("goals.you") : name);

function EvidenceRow({ goal, evidence: e, onJudged }: { goal: Goal; evidence: GoalEvidence; onJudged: (j: GoalJudgment) => void }) {
  const { t, relativeTime } = useI18n();
  return (
    <tr className="align-top" data-testid={`evidence-${goal.key}-${e.position}`}>
      <td className="px-3 py-3 text-muted-foreground">{e.position}</td>
      <td className="px-3 py-3 font-medium">{e.statement}</td>
      <td className="px-3 py-3 text-muted-foreground">{t(`goals.type.${e.type}`)}</td>
      <td className="px-3 py-3">
        {e.produced ? (
          <>
            {e.produced.url ? (
              <a href={e.produced.url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                {e.produced.by}
                {"\u00A0"}
                <ExternalLink className="inline size-3.5 align-[-2px] text-muted-foreground" aria-hidden />
              </a>
            ) : (
              <span>{e.produced.by}</span>
            )}
            {e.produced.summary ? <span className="mt-0.5 block text-xs text-muted-foreground">{e.produced.summary}</span> : null}
            <span className="mt-0.5 block text-xs text-muted-foreground">{relativeTime(e.produced.at)}</span>
          </>
        ) : (
          <span className={e.producedBy ? undefined : "text-muted-foreground"}>{who(t, e.producedBy)}</span>
        )}
      </td>
      <td className="px-3 py-3">{who(t, e.checkedBy)}</td>
      <td className="px-3 py-3">
        <span className="flex items-center gap-1.5">
          <Mark state={e.state} />
          {t(`goals.state.${e.state}`)}
        </span>
        {e.judgment ? (
          <span className="mt-1 block text-xs text-muted-foreground">
            {t("goals.judgedBy", { name: who(t, e.judgment.by), time: relativeTime(e.judgment.at) })}
            {e.judgment.note ? `: ${e.judgment.note}` : ""}
          </span>
        ) : waitsOnYou(e) ? (
          <JudgeForm goal={goal} evidence={e} onJudged={onJudged} />
        ) : null}
      </td>
    </tr>
  );
}

function JudgeForm({ goal, evidence, onJudged }: { goal: Goal; evidence: GoalEvidence; onJudged: (j: GoalJudgment) => void }) {
  const { t } = useI18n();
  const services = useServices();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  async function judge(verdict: GoalJudgment["verdict"]) {
    if (sending || (verdict === "rejected" && !note.trim())) return;
    setSending(true);
    try {
      onJudged(await services.goals.judge(goal.key, evidence.position, verdict, note.trim() || undefined));
      toast.success(t(verdict === "verified" ? "goals.verifiedToast" : "goals.rejectedToast"));
    } catch (error) {
      toast.error(errorMessage(t, error));
    } finally {
      setSending(false);
    }
  }

  if (rejecting) {
    return (
      <form
        className="mt-2 space-y-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          void judge("rejected");
        }}
      >
        <Input autoFocus aria-label={t("goals.rejectNote")} placeholder={t("goals.rejectNote")} value={note} onChange={(ev) => setNote(ev.target.value)} />
        <span className="flex gap-2">
          <Button type="submit" size="sm" variant="destructive" disabled={!note.trim() || sending}>
            {t("goals.reject")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setRejecting(false)}>
            {t("goals.cancel")}
          </Button>
        </span>
      </form>
    );
  }
  return (
    <span className="mt-2 flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={sending} onClick={() => void judge("verified")} data-testid={`verify-${goal.key}-${evidence.position}`}>
        {t("goals.verify")}
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={sending} onClick={() => setRejecting(true)}>
        {t("goals.reject")}
      </Button>
    </span>
  );
}
