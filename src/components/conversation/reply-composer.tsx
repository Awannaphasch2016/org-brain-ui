"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { FileText, Loader2, Lock, Paperclip, SendHorizontal, X } from "lucide-react";
import { REPLY_FILE_TYPES, type AgentRun, type ReplyFile, type ReplyFileInput, type ReplyFileProblem } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { useServices } from "@/services/provider";
import { hasErrorReason, isServiceError } from "@/services/errors";
import { useProject } from "@/components/project/project-context";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { errorMessage } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatFileSize, replyFileProblem } from "@/lib/reply-files";
import { cn } from "@/lib/utils";
import type { ConversationData } from "./conversation-panel";

/**
 * Whether a reply can be sent now (D4):
 * - `card`: an approval card waits on this step; a message would be held (TR-X-18).
 * - `running`: the agent is working (starting, running, or writing a message).
 * - `open`: the agent waits for an answer, replied without a card, or may have
 *   stopped, failed or stopped before starting; a reply continues it.
 */
export type ReplyState = "card" | "running" | "open";

export function replyState(run: AgentRun | null, data: ConversationData, stage: string, streaming: boolean): ReplyState {
  if (Object.values(data.reviews).some((r) => r.stage === stage && r.status === "pending")) return "card";
  if (streaming) return "running";
  if (run && run.step === stage && (run.status === "starting" || run.status === "running")) return "running";
  return "open";
}

const PROBLEM_KEY = {
  file_type: "reply.fileType",
  file_size: "reply.fileSize",
  file_count: "reply.fileCount",
  file_encoding: "reply.fileEncoding",
  file_duplicate: "reply.fileDuplicate",
} as const;

function problemText(t: TFunction, name: string, problem: string) {
  return t(PROBLEM_KEY[problem as ReplyFileProblem] ?? "reply.fileType", { name });
}

/** Reads a file as UTF-8 text; null when it isn't valid UTF-8. */
async function readUtf8(file: File): Promise<string | null> {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return null;
  }
}

/** File chips: removable while composing, read-only (with a link when there is one) on a sent reply. */
export function FileChips({
  files,
  onRemove,
  label,
}: {
  files: (ReplyFile | ReplyFileInput)[];
  onRemove?: (name: string) => void;
  label: string;
}) {
  const { t } = useI18n();
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={label}>
      {files.map((f) => {
        const url = "url" in f ? f.url : undefined;
        const title = "path" in f ? f.path : f.name;
        const body = (
          <>
            <FileText className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="max-w-48 truncate font-medium">{f.name}</span>
            {typeof f.size === "number" && <span className="text-muted-foreground">{formatFileSize(f.size)}</span>}
          </>
        );
        return (
          <li
            key={f.name}
            data-file-chip={f.name}
            title={title}
            className="inline-flex items-center gap-1.5 rounded-md border bg-background py-1 pl-2 pr-1.5 text-xs"
          >
            {url ? (
              <a href={url} className="inline-flex items-center gap-1.5 hover:underline" target="_blank" rel="noreferrer">
                {body}
              </a>
            ) : (
              body
            )}
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(f.name)}
                className="ml-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={t("reply.removeFile", { name: f.name })}
              >
                <X className="size-3" aria-hidden />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The conversation composer at the bottom of the current step (D4). Members
 * with `run.reply` only. Enabled while the agent works (the message goes to the
 * running agent, as in Slack: TR-TM-01), waits for an answer, replied without a
 * card, or may have stopped / failed (a reply continues it). Off, with the
 * reason, only while an approval card waits.
 */
export function ReplyComposer({
  state,
  run,
  undelivered,
  notStarted,
  openQuestion,
}: {
  state: ReplyState;
  run: AgentRun | null;
  undelivered?: boolean;
  notStarted?: boolean;
  openQuestion?: boolean;
}) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { can } = useProject();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<ReplyFileInput[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  /** The attached files, also kept in a ref so overlapping picks and removals never use a stale list. */
  const filesRef = useRef<ReplyFileInput[]>([]);

  if (!can("run.reply")) return null;

  const disabled = state === "card" || sending;

  const updateFiles = (next: ReplyFileInput[]) => {
    filesRef.current = next;
    setFiles(next);
  };

  const attach = async (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    if (fileInput.current) fileInput.current.value = "";
    if (!picked.length) return;
    // Read only files whose type and size pass; the rule is checked again on the list as it is then.
    const read = await Promise.all(picked.map(async (file) => (replyFileProblem(file, []) ? null : readUtf8(file))));
    const next = [...filesRef.current];
    const problems: string[] = [];
    picked.forEach((file, i) => {
      const problem = replyFileProblem(file, next);
      const content = read[i];
      if (problem) problems.push(problemText(t, file.name, problem));
      else if (content === null) problems.push(problemText(t, file.name, "file_encoding"));
      else next.push({ name: file.name, text: content, size: file.size });
    });
    updateFiles(next);
    setErrors(problems);
  };

  const send = async () => {
    if (disabled) return;
    if (!text.trim()) {
      if (files.length) setErrors([t("reply.textRequired")]);
      return;
    }
    setSending(true);
    setErrors([]);
    try {
      await services.replies.send(ws.projectId, { text: text.trim(), files });
      setText("");
      updateFiles([]);
      textarea.current?.focus();
    } catch (e) {
      if (hasErrorReason(e, "reply_blocked_by_card")) setErrors([t("reply.blockedByCard")]);
      else if (isServiceError(e) && e.details?.files?.length) setErrors(e.details.files.map((f) => problemText(t, f.name, f.reason)));
      else if (isServiceError(e) && e.details?.fieldErrors?.text) setErrors([t("reply.textRequired")]);
      else if (hasErrorReason(e, "not_started")) setErrors([e.message]);
      else setErrors([errorMessage(t, e)]);
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const hint = undelivered
    ? t("reply.hintRevisionNotDelivered")
    : notStarted
      ? t("reply.hintNotStarted")
      : openQuestion
        ? t("reply.hintWaiting")
        : run && (run.status === "failed" || run.status === "stopped_before_start")
          ? t("reply.hintFailed")
          : run?.status === "may_have_stopped"
            ? t("reply.hintStopped")
            : t("reply.hintReplied");
  const reasonId = "reply-composer-reason";

  return (
    <section aria-label={t("reply.label")} data-reply-state={state} className="border-t bg-background px-6 py-3">
      <div className="mx-auto max-w-3xl space-y-2">
        {state === "card" ? (
          <p id={reasonId} className="flex items-start gap-2 rounded-md border border-warning/25 bg-warning-soft px-3 py-2 text-sm" role="status">
            <Lock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {t("reply.blockedByCard")}
          </p>
        ) : state === "running" ? (
          <p id={reasonId} className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {t("reply.running")}
          </p>
        ) : (
          <div className="flex items-start gap-4 text-xs text-muted-foreground">
            <p id={reasonId} className="min-w-0 flex-1">
              {hint}
            </p>
            <span className="hidden shrink-0 md:block">{t("reply.keys")}</span>
          </div>
        )}
        <div
          className={cn(
            "rounded-lg border bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
            disabled && "bg-muted/40",
          )}
        >
          <Textarea
            ref={textarea}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={disabled}
            rows={2}
            aria-label={t("reply.label")}
            aria-describedby={reasonId}
            placeholder={state === "card" ? t("reply.placeholderBlocked") : state === "running" ? t("reply.placeholderRunning") : t("reply.placeholder")}
            className="max-h-48 min-h-14 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 disabled:bg-transparent"
          />
          {files.length > 0 && (
            <div className="px-2.5 pb-2">
              <FileChips files={files} onRemove={disabled ? undefined : (name) => updateFiles(filesRef.current.filter((f) => f.name !== name))} label={t("reply.attachedFiles")} />
            </div>
          )}
          <div className="flex items-center gap-2 border-t px-2 py-1.5">
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={REPLY_FILE_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => void attach(e.target.files)}
              data-reply-file-input
            />
            <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => fileInput.current?.click()}>
              <Paperclip className="size-3.5" aria-hidden />
              {t("reply.attach")}
            </Button>
            <span className="hidden min-w-0 flex-1 truncate text-xs text-muted-foreground sm:block">
              {t("reply.fileRule")}
            </span>
            <Button type="button" size="sm" className="ml-auto" disabled={disabled || (!text.trim() && !files.length)} onClick={() => void send()}>
              {sending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <SendHorizontal className="size-3.5" aria-hidden />}
              {sending ? t("reply.sending") : t("reply.send")}
            </Button>
          </div>
        </div>
        {errors.length > 0 && (
          <ul role="alert" className="space-y-0.5 text-sm text-destructive" data-reply-errors>
            {errors.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
