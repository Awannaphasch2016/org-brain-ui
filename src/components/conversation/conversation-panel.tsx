"use client";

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
import { MessageItem } from "./message-item";
import { DesignComposer } from "./design-composer";

export interface ConversationData {
  messages: Message[];
  questions: Record<string, Question>;
  reviews: Record<string, Review>;
}

export function ConversationPanel() {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { project, can } = useProject();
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

  const messages = useMemo(() => data?.messages ?? [], [data]);
  const last = messages.at(-1);
  const contentKey = `${messages.length}:${last?.content.length ?? 0}:${last?.queueStatus ?? ""}`;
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
  const working = !ws.historical && (project.status === "running" || project.status === "finalizing") && project.currentStage === ws.stage;
  const showComposer = ws.stage === "design" && !ws.historical && project.currentStage === "design" && can("design.instruct") && project.status !== "failed";

  return (
    <section aria-label={t("conversation.label")} className="relative flex min-w-[380px] flex-1 flex-col bg-surface">
      <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto max-w-3xl space-y-4 px-6 py-6">
          {loading ? (
            <LoadingState />
          ) : error && !data ? (
            <ErrorState error={error} onRetry={reload} />
          ) : messages.length === 0 ? (
            <EmptyState icon={MessagesSquare} title={t("conversation.empty")} />
          ) : (
            <>
              {!showComposer && !ws.historical && (
                <p className="rounded-lg border border-dashed bg-background px-3 py-2 text-xs text-muted-foreground">{t("conversation.readOnlyHint")}</p>
              )}
              <ol className="space-y-4" aria-label={t("conversation.label")}>
                {messages.map((m) => (
                  <li key={m.id}>
                    <MessageItem message={m} data={data!} />
                  </li>
                ))}
              </ol>
            </>
          )}
          {(working || streaming) && (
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
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      {showComposer && <DesignComposer reviewPending={Object.values(data?.reviews ?? {}).some((r) => r.status === "pending")} />}
    </section>
  );
}
