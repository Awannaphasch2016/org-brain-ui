"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Loader2, MessageCircleQuestion, RotateCcw, Search, XCircle } from "lucide-react";
import type { AgentRun, ProjectId } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { hasErrorReason } from "@/services/errors";
import { useProjectLive } from "@/hooks/use-live";
import { useProject } from "@/components/project/project-context";
import { errorMessage } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

/** The current step's agent run, updated live by `run.updated` (D3). */
const CREDENTIAL_ERROR = /\b(api key|credential|token)\b.*\b(expired|invalid|revoked|missing)\b|\bunauthori[sz]ed\b/i;

export function useCurrentRun(projectId: ProjectId) {
  const services = useServices();
  return useProjectLive<AgentRun | null>(projectId, () => services.runs.getCurrent(projectId), [], ["run.updated", "stage.updated", "project.updated"]).data;
}

/** Re-renders every `ms`, for the elapsed time. */
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

const TONE = {
  info: "border-primary/15 bg-info-soft text-accent-foreground",
  muted: "border-border bg-background text-muted-foreground",
  warning: "border-warning/25 bg-warning-soft text-foreground",
  danger: "border-destructive/25 bg-danger-soft text-foreground",
} as const;

/**
 * The agent-run status line under the conversation of the current step, with
 * Slack's wording for each state (AR-01 to AR-08). Check now and Try again need
 * `run.continue`; others see the state without the buttons.
 */
export function RunStatusLine({ run }: { run: AgentRun }) {
  const { t, stageName, relativeTime } = useI18n();
  const services = useServices();
  const { can, stages } = useProject();
  const [busy, setBusy] = useState(false);
  const now = useNow(15000);
  const canContinue = can("run.continue");
  // D12: a re-opened Build round is the defect-fix build.
  const round = stages.find((x) => x.key === run.step)?.round;
  const step = run.step === "bld" && round && round > 1 ? t("run.defectFixBuild", { n: round }) : stageName(run.step);

  if (run.status === "finished") return null;

  const act = async (action: "check" | "retry") => {
    setBusy(true);
    try {
      if (action === "check") {
        const { message } = await services.runs.checkNow(run.id);
        toast.success(message);
      } else await services.runs.retry(run.id);
    } catch (e) {
      toast.error(hasErrorReason(e, "run_changed") ? t("run.runChanged") : errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  const minutes = Math.floor(Math.max(0, now - new Date(run.startedAt).getTime()) / 60000);
  const elapsed = minutes < 1 ? t("run.elapsedUnderMinute") : t("run.elapsed", { n: minutes });

  let tone: keyof typeof TONE = "info";
  let Icon = Loader2;
  let text: string;
  let note: string | null = null;
  let meta: string | null = null;
  let button: "check" | "retry" | null = null;
  switch (run.status) {
    case "starting":
      text = t("run.starting", { step });
      break;
    case "running":
      text = run.progress
        ? t("run.running", { step, k: run.progress.current, n: run.progress.total, label: run.progress.label })
        : t("run.runningPlain", { step });
      meta = elapsed;
      break;
    case "waiting_for_answer":
      tone = "muted";
      Icon = MessageCircleQuestion;
      text = t("run.waiting", { step });
      break;
    case "may_have_stopped":
      tone = "warning";
      Icon = AlertTriangle;
      text = t("run.mayHaveStopped", { step });
      note = canContinue ? t("run.pressCheckNow") : t("run.othersCheckNow");
      meta = t("run.lastActivity", { time: relativeTime(run.lastActivityAt) });
      button = "check";
      break;
    case "failed":
      tone = "danger";
      Icon = XCircle;
      text = t("run.failed", { step, error: (run.error ?? "").replace(/\.$/, "") });
      // A credential error fails again on retry until an admin fixes the key (#200).
      note = CREDENTIAL_ERROR.test(run.error ?? "") ? t("run.keyNeedsAdmin") : canContinue ? t("run.pressTryAgain") : t("run.othersTryAgain");
      button = "retry";
      break;
    case "stopped_before_start":
      tone = "danger";
      Icon = XCircle;
      text = t("run.stoppedBeforeStart", { step });
      note = canContinue ? t("run.pressTryAgain") : t("run.othersTryAgain");
      button = "retry";
      break;
  }

  const spinning = run.status === "starting" || run.status === "running";
  return (
    <section
      aria-label={t("run.label")}
      data-run-status={run.status}
      className={cn("rounded-lg border px-3 py-2.5 text-sm", TONE[tone])}
    >
      <div className="flex items-start gap-2.5">
        <Icon
          className={cn(
            "mt-0.5 size-4 shrink-0",
            spinning && "animate-spin text-primary",
            tone === "warning" && "text-warning",
            tone === "danger" && "text-destructive",
          )}
          aria-hidden
        />
        <div className="min-w-0 flex-1 space-y-1" role="status">
          <p className="font-medium">{text}</p>
          {note && <p className="text-muted-foreground">{note}</p>}
          {run.status === "running" && run.progress && (
            <Progress value={(run.progress.current / run.progress.total) * 100} className="mt-1.5 h-1.5 bg-background" aria-hidden />
          )}
        </div>
        {meta && <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">{meta}</span>}
      </div>
      {button && canContinue && (
        <div className="mt-2 flex justify-end">
          <Button size="sm" variant={button === "retry" ? "default" : "outline"} onClick={() => act(button)} disabled={busy}>
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : button === "retry" ? (
              <RotateCcw className="size-3.5" aria-hidden />
            ) : (
              <Search className="size-3.5" aria-hidden />
            )}
            {busy ? (button === "retry" ? t("run.retrying") : t("run.checking")) : button === "retry" ? t("run.tryAgain") : t("run.checkNow")}
          </Button>
        </div>
      )}
    </section>
  );
}
