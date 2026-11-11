"use client";

import { Bot, CheckCircle2, CircleDot, Clock, Loader2, Shield, SquareMousePointer } from "lucide-react";
import type { Message } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useSession } from "@/components/app/session";
import { UserAvatar } from "@/components/common/user-avatar";
import { Markdown } from "@/components/common/markdown";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { cn } from "@/lib/utils";
import { ReferenceList } from "./reference-chip";
import { QuestionGroup } from "./question-card";
import { ReviewCard } from "./review-card";
import { FinalizationCard } from "./finalization-card";
import type { ConversationData } from "./conversation-panel";

export function MessageItem({ message: m, data }: { message: Message; data: ConversationData }) {
  const { t, formatDateTime, relativeTime } = useI18n();
  const { userById } = useSession();
  const ws = useWorkspace();
  const time = (
    <time dateTime={m.createdAt} title={formatDateTime(m.createdAt)} className="text-xs text-muted-foreground">
      {relativeTime(m.createdAt)}
    </time>
  );

  if (m.kind === "status") {
    const system = m.author.type === "system";
    return (
      <div className={cn("flex items-start gap-2.5 pl-1.5 text-sm", system && "rounded-lg border border-destructive/20 bg-danger-soft p-3")}>
        {system ? (
          <Shield className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        ) : (
          <CircleDot className="mt-1 size-3 shrink-0 text-primary/70" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            {system && <span className="sr-only">{t("conversation.system")}: </span>}
            <span className={cn(system ? "text-foreground" : "text-muted-foreground")}>{m.content}</span>
            {time}
          </div>
          <ReferenceList references={m.references} />
        </div>
      </div>
    );
  }

  if (m.kind === "completion") {
    return (
      <div className="flex items-center gap-3 py-1" role="note">
        <span className="h-px flex-1 bg-success/30" aria-hidden />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-success/25 bg-success-soft px-3 py-1 text-xs font-medium text-success">
          <CheckCircle2 className="size-3.5" aria-hidden />
          {m.content}
        </span>
        <span className="h-px flex-1 bg-success/30" aria-hidden />
      </div>
    );
  }

  if (m.kind === "instruction" && m.author.type === "user") {
    const user = userById(m.author.userId);
    const q = m.queueStatus;
    return (
      <div className="flex justify-end gap-2.5">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary/[0.07] px-4 py-3 ring-1 ring-primary/15">
          <div className="mb-1 flex items-center justify-end gap-2 text-xs">
            {q && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                  q === "queued" && "bg-warning-soft text-warning",
                  q === "processing" && "bg-info-soft text-accent-foreground",
                  q === "done" && "bg-success-soft text-success",
                  q === "not_applied" && "bg-muted text-muted-foreground",
                )}
              >
                {q === "queued" ? <Clock className="size-3" aria-hidden /> : q === "processing" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <CheckCircle2 className="size-3" aria-hidden />}
                {t(`composer.${q === "not_applied" ? "notApplied" : q}`)}
              </span>
            )}
            {time}
          </div>
          <p className="whitespace-pre-wrap text-sm">{m.content}</p>
          {m.componentRefs && m.componentRefs.length > 0 && (
            <ul className="mt-2 flex flex-wrap justify-end gap-1.5" aria-label={t("composer.attached")}>
              {m.componentRefs.map((c) => (
                <li key={c.componentId}>
                  <button
                    type="button"
                    onClick={() => ws.focusPreview(c.screenId, c.componentId)}
                    className="inline-flex items-center gap-1 rounded-md border border-primary/20 bg-background px-2 py-0.5 text-xs hover:bg-accent"
                  >
                    <SquareMousePointer className="size-3 text-primary" aria-hidden />
                    {c.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <UserAvatar user={user} className="mt-0.5" />
      </div>
    );
  }

  const body = (() => {
    switch (m.kind) {
      case "question":
        return <QuestionGroup ids={m.questionIds ?? []} data={data} title={m.content || undefined} />;
      case "review":
        return m.reviewId && data.reviews[m.reviewId] ? <ReviewCard review={data.reviews[m.reviewId]} /> : null;
      case "finalization":
        return <FinalizationCard message={m} />;
      default:
        return (
          <>
            <Markdown>{m.content + (m.streaming ? " ▍" : "")}</Markdown>
            <ReferenceList references={m.references} />
          </>
        );
    }
  })();

  return (
    <article className="flex gap-3" aria-busy={m.streaming || undefined}>
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
        <Bot className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-baseline gap-2">
          <span className="text-sm font-semibold">{t("conversation.ai")}</span>
          {time}
        </div>
        {body}
      </div>
    </article>
  );
}
