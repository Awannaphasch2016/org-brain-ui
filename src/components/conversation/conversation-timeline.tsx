"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight, ClipboardCheck, History, MessageCircleQuestion, SquareMousePointer } from "lucide-react";
import type { Message } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { cn } from "@/lib/utils";
import { MessageItem } from "./message-item";
import { valueToText } from "./question-card";
import type { ConversationData } from "./conversation-panel";

/**
 * Conversation with finished work folded into one-line rows. Anything that
 * still needs attention (open questions, pending reviews, streaming or recent
 * AI output) stays fully expanded. A row expands on click; "show full
 * history" expands everything.
 */
type Row = { kind: "live"; message: Message } | { kind: "done"; id: string; messages: Message[] };

const isUser = (m: Message) => m.author.type === "user";

function isFinishedInteraction(m: Message, data: ConversationData) {
  if (m.kind === "question") {
    const qs = (m.questionIds ?? []).map((id) => data.questions[id]).filter(Boolean);
    return qs.length > 0 && qs.every((q) => q.status === "locked" || q.status === "closed");
  }
  if (m.kind === "review") return Boolean(m.reviewId && data.reviews[m.reviewId] && data.reviews[m.reviewId].status !== "pending");
  if (m.kind === "instruction") return m.queueStatus === "done" || m.queueStatus === "not_applied";
  return false;
}

/** Still waiting on someone: never folded, wherever it sits in the conversation. */
function needsAttention(m: Message, data: ConversationData) {
  if (m.kind === "question") return (m.questionIds ?? []).some((id) => ["open", "answered"].includes(data.questions[id]?.status ?? ""));
  if (m.kind === "review") return Boolean(m.reviewId && data.reviews[m.reviewId]?.status === "pending");
  if (m.kind === "instruction") return m.queueStatus === "queued" || m.queueStatus === "processing";
  return false;
}

/** Splits messages into finished rows (folded) and live messages. */
function buildRows(messages: Message[], data: ConversationData, historical: boolean): Row[] {
  // Everything up to the most recent finished interaction counts as history.
  let boundary = -1;
  messages.forEach((m, i) => {
    if (isFinishedInteraction(m, data)) boundary = i;
  });
  if (historical) boundary = messages.length - 1;

  const rows: Row[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const neverFold = m.kind === "completion" || m.kind === "finalization" || m.streaming;
    const folded = !neverFold && !needsAttention(m, data) && (i <= boundary || isFinishedInteraction(m, data));
    if (!folded) {
      rows.push({ kind: "live", message: m });
      continue;
    }
    // A finished design instruction and the AI's reply fold into one row.
    const next = messages[i + 1];
    if (m.kind === "instruction" && next && next.author.type === "ai" && next.kind === "text" && !next.streaming) {
      rows.push({ kind: "done", id: m.id, messages: [m, next] });
      i++;
      continue;
    }
    rows.push({ kind: "done", id: m.id, messages: [m] });
  }
  return rows;
}

function plain(markdown: string, max = 110) {
  const firstLine = markdown.split("\n").find((l) => l.trim()) ?? "";
  // Strip markdown markers only; underscores inside identifiers (AWS_DEPLOY_ROLE_ARN) are text.
  const text = firstLine
    .replace(/^\s*(?:#+|>)\s*/, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|[^\w*])[*_](?=\S)(.+?)(?<=\S)[*_](?![\w*])/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function summarize(row: Extract<Row, { kind: "done" }>, data: ConversationData, t: TFunction) {
  const [m, reply] = row.messages;
  if (m.kind === "instruction") {
    // Short fixed label; the details are one click away.
    return { Icon: SquareMousePointer, text: reply ? t("conversation.revision") : m.content };
  }
  if (m.kind === "question") {
    const qs = (m.questionIds ?? []).map((id) => data.questions[id]).filter(Boolean);
    if (qs.length === 1) {
      const q = qs[0];
      return { Icon: MessageCircleQuestion, text: `${q.title}: ${q.answer ? valueToText(t, q, q.answer.value) : t("question.closed")}` };
    }
    return {
      Icon: MessageCircleQuestion,
      text: `${m.content || t("conversation.questionsAnswered", { n: qs.length })} — ${qs.map((q) => q.title).join(", ")}`,
    };
  }
  if (m.kind === "review" && m.reviewId) {
    const r = data.reviews[m.reviewId];
    const reason = r?.decisions.find((d) => d.decision === "rejected")?.reason;
    return {
      Icon: ClipboardCheck,
      text: `${t("conversation.reviewRound", { n: r?.round ?? 1 })} · ${r ? t(`review.${r.status}`) : ""}${reason ? ` — ${reason}` : ""}`,
    };
  }
  return { Icon: Check, text: m.summary || plain(m.content) };
}

export function ConversationTimeline({
  messages,
  data,
  historical,
  focusTarget,
}: {
  messages: Message[];
  data: ConversationData;
  historical: boolean;
  focusTarget: string | null;
}) {
  const { t, relativeTime } = useI18n();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const rows = buildRows(messages, data, historical);
  const doneCount = rows.filter((r) => r.kind === "done").length;

  // Deep links to a folded question or review open that row.
  const containsTarget = (row: Extract<Row, { kind: "done" }>) =>
    Boolean(
      focusTarget &&
        row.messages.some(
          (m) => (m.questionIds ?? []).some((q) => `q-${q}` === focusTarget) || (m.reviewId && `r-${m.reviewId}` === focusTarget),
        ),
    );

  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      {doneCount > 0 && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <History className="size-3.5" aria-hidden />
          <span>{t("conversation.history", { n: doneCount })}</span>
          <button type="button" onClick={() => setShowAll((v) => !v)} className="ml-auto font-medium text-primary hover:underline" aria-pressed={showAll}>
            {showAll ? t("conversation.hideAll") : t("conversation.showAll")}
          </button>
        </div>
      )}
      <ol className="space-y-2" aria-label={t("conversation.label")}>
        {rows.map((row) => {
          if (row.kind === "live") {
            return (
              <li key={row.message.id} className="pt-2">
                <MessageItem message={row.message} data={data} />
              </li>
            );
          }
          const open = showAll || expanded.has(row.id) || containsTarget(row);
          const s = summarize(row, data, t);
          const last = row.messages[row.messages.length - 1];
          return (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => toggle(row.id)}
                aria-expanded={open}
                className={cn(
                  "group flex w-full items-center gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:border-border hover:bg-background",
                  open && "border-border bg-background",
                )}
              >
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                  <s.Icon className="size-3" aria-hidden />
                </span>
                <span className={cn("min-w-0 flex-1 truncate", isUser(row.messages[0]) && "text-foreground/80")}>{s.text}</span>
                <time dateTime={last.createdAt} className="shrink-0 text-xs text-muted-foreground/80">
                  {relativeTime(last.createdAt)}
                </time>
                {open ? (
                  <ChevronDown className="size-3.5 shrink-0" aria-hidden />
                ) : (
                  <ChevronRight className="size-3.5 shrink-0" aria-hidden />
                )}
                <span className="sr-only">{open ? t("conversation.collapse") : t("conversation.expand")}</span>
              </button>
              {open && (
                <div className="mt-2 space-y-4 border-l-2 border-border pb-2 pl-4">
                  {row.messages.map((m) => (
                    <MessageItem key={m.id} message={m} data={data} />
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
