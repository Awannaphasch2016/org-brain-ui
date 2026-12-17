"use client";

import { cn } from "@/lib/utils";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDown, Loader2, MessagesSquare } from "lucide-react";
import type { Message, Question, Review } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useProject } from "@/components/project/project-context";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { ConversationTimeline } from "./conversation-timeline";
import { RunStatusLine, useCurrentRun } from "./run-status-line";
import { ReplyComposer, replyState } from "./reply-composer";
import { RecordingNotice } from "./recording-notice";
import { answerableWhileCardWaits } from "./question-card";

export interface ConversationData {
  messages: Message[];
  questions: Record<string, Question>;
  reviews: Record<string, Review>;
}

export function ConversationPanel({ className }: { className?: string } = {}) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { project, stages } = useProject();
  const searchParams = useSearchParams();
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const lastAnnounced = useRef<string | null>(null);
  const handledFocus = useRef<string | null>(null);

  const { data, error, loading, reload } = useProjectLive<ConversationData>(
    ws.projectId,
    async () => {
      const [messages, questions, reviews] = await Promise.all([
        services.conversation.listMessages(ws.projectId, ws.stage),
        services.questions.listForStage(ws.projectId, ws.stage),
        services.approvals.listForStage(ws.projectId, ws.stage),
      ]);
      return {
        messages,
        questions: Object.fromEntries(questions.map((q) => [q.id, q])),
        reviews: Object.fromEntries(reviews.map((r) => [r.id, r])),
      };
    },
    [ws.stage],
    ["message.created", "message.updated", "message.delta", "question.updated", "review.updated", "stage.updated", "project.updated", "inputs.updated"],
  );

  // The current step's agent run (D3) replaces "AI is working…" while it has a state to show.
  const run = useCurrentRun(ws.projectId);
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const last = messages.at(-1);
  const contentKey = `${messages.length}:${last?.content.length ?? 0}:${run?.id ?? ""}:${run?.status ?? ""}`;
  const focusTarget = searchParams.get("question") ? `q-${searchParams.get("question")}` : searchParams.get("review") ? `r-${searchParams.get("review")}` : null;

  // Auto-scroll toward new content while the reader is at the bottom.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !data) return;
    if (focusTarget && handledFocus.current !== focusTarget) return;
    if (atBottom.current) el.scrollTop = el.scrollHeight;
    else setShowJump(true);
  }, [contentKey, data, focusTarget]);

  // Deep links: open the exact question/approval card.
  useEffect(() => {
    if (!data || !focusTarget || handledFocus.current === focusTarget) return;
    const el = document.getElementById(focusTarget);
    if (!el) return;
    handledFocus.current = focusTarget;
    atBottom.current = false;
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
    el.classList.remove("flash-focus");
    void el.offsetWidth;
    el.classList.add("flash-focus");
  }, [data, focusTarget]);

  // Accessible announcement when an AI message finishes streaming.
  useEffect(() => {
    const done = [...messages].reverse().find((m) => m.author.type !== "user" && !m.streaming);
    if (!done || done.id === lastAnnounced.current) return;
    const first = lastAnnounced.current === null;
    lastAnnounced.current = done.id;
    if (first) return;
    const text = done.kind === "question" ? t("question.awaiting") : done.kind === "review" ? t("review.title") : done.content;
    setAnnouncement(`${t("conversation.ai")}: ${text.replace(/[*#_`]/g, "").slice(0, 160)}`);
  }, [messages, t]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current) setShowJump(false);
  };
  const jump = () => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    atBottom.current = true;
    setShowJump(false);
  };

  const streaming = messages.some((m) => m.streaming);
  const currentStep = !ws.historical && project.currentStage === ws.stage;
  // Nothing posted and nothing running (#104, #113: Org Brain may send a `waiting` run with no session).
  // A question waiting in this step: a reply answers it (#113), so the composer says so instead of "continue".
  // While a card waits only an answer by option reaches the agent; other questions aren't "waiting for an answer below" (#125).
  const cardWaits = Object.values(data?.reviews ?? {}).some((r) => r.stage === ws.stage && r.status === "pending");
  const openQuestion = Object.values(data?.questions ?? {}).some(
    (q) => q.stage === ws.stage && q.status === "open" && (!cardWaits || answerableWhileCardWaits(q)),
  );
  // A run that failed or stopped before posting is not "not started": its status line says so and offers Try again (#200).
  const ended = run && ["failed", "may_have_stopped", "stopped_before_start"].includes(run.status);
  const notStarted = !openQuestion && !ended && messages.length === 0 && (!run || (run.status !== "running" && run.status !== "starting"));
  // A run that has ended (`done`, final) isn't working, even while the project says it runs (#118).
  // Nor is one `waiting` with no question here to answer: its turn is over (#118).
  const idleWait = run?.status === "waiting_for_answer" && !openQuestion;
  const working = currentStep && !notStarted && run?.status !== "finished" && !idleWait && !openQuestion && (project.status === "running" || project.status === "finalizing");
  const recording = currentStep ? stages.find((s) => s.key === ws.stage)?.recording : undefined;
  // "Waiting for an answer below" only when there is a question below to answer (#118).
  const showRun = Boolean(currentStep && !notStarted && run && !idleWait && run.step === ws.stage && run.status !== "finished" && data);

  return (
    <section aria-label={t("conversation.label")} className={cn("relative flex min-w-0 flex-1 flex-col bg-surface md:min-w-[380px]", className)}>
      <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto max-w-3xl space-y-4 px-3 py-4 md:px-6 md:py-6">
          {loading ? (
            <LoadingState />
          ) : error && !data ? (
            <ErrorState error={error} onRetry={reload} />
          ) : messages.length === 0 ? (
            <EmptyState icon={MessagesSquare} title={t("conversation.empty")} />
          ) : (
            <>
              {!ws.historical && (
                <p className="rounded-lg border border-dashed bg-background px-3 py-2 text-xs text-muted-foreground">{t("conversation.readOnlyHint")}</p>
              )}
              <ConversationTimeline messages={messages} data={data!} historical={ws.historical || project.currentStage !== ws.stage} focusTarget={focusTarget} />
            </>
          )}
          {recording ? (
            <RecordingNotice stage={ws.stage} recording={recording} />
          ) : showRun && run ? (
            <RunStatusLine run={run} />
          ) : (working || streaming) && (
            <p className="flex items-center gap-2 pl-1 text-xs text-muted-foreground" role="status">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              {streaming ? t("conversation.streaming") : t("conversation.working")}
            </p>
          )}
        </div>
      </div>
      {showJump && (
        <button
          type="button"
          onClick={jump}
          className="absolute bottom-24 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-xs font-medium shadow-md hover:bg-muted"
        >
          <ArrowDown className="size-3.5" aria-hidden />
          {t("conversation.newMessages")}
        </button>
      )}
      {currentStep && !recording && data && run !== undefined && <ReplyComposer state={replyState(run, data, ws.stage, streaming)} run={run} notStarted={notStarted} openQuestion={openQuestion} undelivered={Object.values(data.reviews).some((r) => r.stage === ws.stage && r.revisionNotDelivered)} />}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </section>
  );
}
