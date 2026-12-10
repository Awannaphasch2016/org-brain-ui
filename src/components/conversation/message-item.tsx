"use client";

import { Bot, CheckCircle2, CircleDot, Shield } from "lucide-react";
import type { Message } from "@/domain/types";
import { useI18n } from "@/i18n";
import { Markdown } from "@/components/common/markdown";
import { cn } from "@/lib/utils";
import { ReferenceList } from "./reference-chip";
import { QuestionGroup } from "./question-card";
import { ReviewCard } from "./review-card";
import { FinalizationCard } from "./finalization-card";
import type { ConversationData } from "./conversation-panel";

export function MessageItem({ message: m, data }: { message: Message; data: ConversationData }) {
  const { t, formatDateTime, relativeTime } = useI18n();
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
