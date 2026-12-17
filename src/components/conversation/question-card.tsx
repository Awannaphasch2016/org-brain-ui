"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ChevronDown,
  Loader2,
  Lock,
  MessageCircleQuestion,
  Paperclip,
  Sparkles,
  TriangleAlert,
  UserCheck,
  X,
} from "lucide-react";
import type { AnswerValue, InputNode, Question, QuestionOption } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useSession } from "@/components/app/session";
import { useProject } from "@/components/project/project-context";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { errorMessage } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { readUpload } from "@/lib/download";
import { hasErrorReason, isServiceError } from "@/services/errors";
import { cn } from "@/lib/utils";
import { ReferenceList } from "./reference-chip";
import type { ConversationData } from "./conversation-panel";

/**
 * While a card waits on the step, Org Brain still takes an answer that is exactly one of
 * the question's options (#125, org-brain #578): a single choice with no note and no files.
 */
export function answerableWhileCardWaits(q: Question): boolean {
  return q.type === "single_choice" && (q.options?.length ?? 0) > 0;
}

export function QuestionGroup({ ids, data, title }: { ids: string[]; data: ConversationData; title?: string }) {
  const { t } = useI18n();
  const questions = ids.map((id) => data.questions[id]).filter(Boolean);
  // An answer goes to the agent as a reply, which Org Brain holds back while a card waits on the step (#125).
  const cardWaits = (stage: string) => Object.values(data.reviews).some((r) => r.stage === stage && r.status === "pending");
  if (questions.length === 1 && !title) return <QuestionCard question={questions[0]} cardWaits={cardWaits(questions[0].stage)} />;
  return (
    <section className="rounded-xl border bg-background p-3 shadow-xs" aria-label={title ?? t("question.group", { n: questions.length })}>
      <h3 className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold">
        <MessageCircleQuestion className="size-4 text-primary" aria-hidden />
        {title ?? t("question.group", { n: questions.length })}
      </h3>
      <div className="space-y-3">
        {questions.map((q) => (
          <QuestionCard key={q.id} question={q} nested cardWaits={cardWaits(q.stage)} />
        ))}
      </div>
    </section>
  );
}

export function valueToText(t: ReturnType<typeof useI18n>["t"], q: Question, v: AnswerValue) {
  switch (v.type) {
    case "free_text":
      return v.text;
    case "yes_no":
      return `${v.value ? t("common.yes") : t("common.no")}${v.note ? ` — ${v.note}` : ""}`;
    case "single_choice":
      return `${q.options?.find((o) => o.id === v.optionId)?.label ?? v.optionId}${v.note ? ` — ${v.note}` : ""}`;
    case "multi_choice":
      return `${v.optionIds.map((id) => q.options?.find((o) => o.id === id)?.label ?? id).join(", ")}${v.note ? ` — ${v.note}` : ""}`;
  }
}

function noteOf(v?: AnswerValue) {
  return v && v.type !== "free_text" ? (v.note ?? "") : "";
}

function withNote(v: AnswerValue, note: string): AnswerValue {
  if (v.type === "free_text") return v;
  return { ...v, note: note.trim() ? note : undefined };
}

export function QuestionCard({ question: q, nested, cardWaits }: { question: Question; nested?: boolean; cardWaits?: boolean }) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { can, readOnly } = useProject();
  const { session, userById } = useSession();
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  // A question with nobody named (agent questions on real data, #111) is anyone's to answer who may answer.
  const assigned = q.assigneeIds.length === 0 || q.assigneeIds.includes(session.user.id);
  // A finished project is read-only (#182): nothing on it can be answered or edited.
  const mayAnswer = can("question.answer") && assigned && !ws.historical && !readOnly;
  // While a card waits, only a bare option goes through (#125).
  const optionOnly = Boolean(cardWaits) && answerableWhileCardWaits(q);
  const canAnswer = mayAnswer && (!cardWaits || optionOnly);
  const [editing, setEditing] = useState(q.status === "open");
  const [value, setValue] = useState<AnswerValue | undefined>(q.answer?.value);
  const [note, setNote] = useState(noteOf(q.answer?.value));
  const [attachments, setAttachments] = useState<string[]>(q.answer?.attachmentIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const draftLoaded = useRef(false);
  const dirty = useRef(false);


  // Restore personal draft.
  useEffect(() => {
    if (q.status !== "open" || !canAnswer) {
      draftLoaded.current = true;
      return;
    }
    services.questions.getDraft(q.id).then((d) => {
      if (d && !dirty.current) {
        if (d.value) {
          setValue(d.value);
          setNote(noteOf(d.value));
        }
        setAttachments(d.attachmentIds);
        setDraftSavedAt(d.savedAt);
      }
      draftLoaded.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id]);

  // Automatic draft preservation.
  useEffect(() => {
    if (!draftLoaded.current || !dirty.current || q.status !== "open") return;
    const timer = setTimeout(() => {
      services.questions
        .saveDraft(q.id, { value: value ? withNote(value, note) : undefined, attachmentIds: attachments })
        .then(() => setDraftSavedAt(new Date().toISOString()));
    }, 600);
    return () => clearTimeout(timer);
  }, [value, note, attachments, q.id, q.status, services]);

  const change = (v: AnswerValue | undefined) => {
    dirty.current = true;
    setError(null);
    setValue(v);
  };

  const { data: inputNodes } = useProjectLive<InputNode[]>(
    ws.projectId,
    () => (q.allowAttachments || attachments.length ? services.inputs.list(ws.projectId) : Promise.resolve([])),
    [q.allowAttachments, attachments.length > 0],
    ["inputs.updated"],
  );
  const nodeById = (id: string) => inputNodes?.find((n) => n.id === id);
  const pendingAttachments = attachments.some((a) => nodeById(a)?.processing === "not_ready");

  const useSuggested = () => {
    if (!q.recommended) return;
    change(q.recommended);
    setNote(noteOf(q.recommended));
  };

  const submit = async () => {
    const v = value ? withNote(value, optionOnly ? "" : note) : undefined;
    if (!v || (v.type === "free_text" && !v.text.trim())) return setError(q.type === "free_text" ? t("question.errorRequired") : t("question.errorChoose"));
    if (v.type === "multi_choice" && v.optionIds.length === 0) return setError(t("question.errorChooseMany"));
    setSubmitting(true);
    try {
      await services.questions.submitAnswer(q.id, { value: v, attachmentIds: optionOnly ? [] : attachments });
      dirty.current = false;
      setEditing(false);
    } catch (e) {
      setError(isServiceError(e, "validation") ? e.message : hasErrorReason(e, "reply_blocked_by_card") ? t("question.blockedByCard") : errorMessage(t, e));
    } finally {
      setSubmitting(false);
    }
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        const node = await services.inputs.uploadAnswerAttachment(ws.projectId, await readUpload(f));
        dirty.current = true;
        setAttachments((a) => [...a, node.id]);
      }
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const answeredBy = q.answer ? userById(q.answer.answeredBy) : undefined;
  // Edit mode ends automatically once the server locks or closes the question.
  const showForm = canAnswer && (q.status === "open" || (editing && q.status === "answered"));
  const statusTone =
    q.status === "open" ? "border-primary/30 ring-1 ring-primary/10" : q.status === "answered" ? "border-warning/30" : "border-border";

  return (
    <div
      id={`q-${q.id}`}
      tabIndex={-1}
      role="group"
      aria-labelledby={`${uid}-title`}
      className={cn("rounded-lg border bg-background p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring", !nested && "shadow-xs", statusTone)}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h4 id={`${uid}-title`} className="text-sm font-semibold">
            {q.title}
          </h4>
          {promptBody(q) && <p className="mt-1 whitespace-pre-line text-sm text-foreground/90">{promptBody(q)}</p>}
        </div>
        <QuestionStatusPill q={q} />
      </div>

      {(q.explanation || q.references.length > 0) && (
        <Collapsible className="mt-2">
          <CollapsibleTrigger className="group inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
            {t("question.explanation")}
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 rounded-md bg-muted/60 p-3 text-sm text-muted-foreground">
            {q.explanation && <p>{q.explanation}</p>}
            <ReferenceList references={q.references} />
          </CollapsibleContent>
        </Collapsible>
      )}

      {showForm ? (
        <div className="mt-3 space-y-3">
          {/* D10: who can act on this card. */}
          {q.status === "open" && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <UserCheck className="size-4 shrink-0 text-success" aria-hidden />
              {t("question.canAnswer")}
            </p>
          )}
          {optionOnly && (
            <p role="status" className="flex items-start gap-2 rounded-md border border-warning/25 bg-warning-soft px-3 py-2 text-sm">
              <Lock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              {t("question.optionsOnlyWhileCard")}
            </p>
          )}
          {q.recommended && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-primary/15 bg-info-soft px-3 py-2">
              <p className="min-w-0 text-xs text-accent-foreground">
                <Sparkles className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
                <span className="font-medium">{t("question.suggested")}:</span> {valueToText(t, q, q.recommended)}
              </p>
              <Button type="button" size="xs" variant="outline" onClick={useSuggested}>
                {t("question.useSuggested")}
              </Button>
            </div>
          )}
          <AnswerInput q={q} value={value} onChange={change} uid={uid} invalid={Boolean(error)} />
          {q.type !== "free_text" && !optionOnly && (
            <div>
              <Label htmlFor={`${uid}-note`} className="mb-1 text-xs text-muted-foreground">
                {t("question.note")}
              </Label>
              <Textarea
                id={`${uid}-note`}
                rows={1}
                value={note}
                onChange={(e) => {
                  dirty.current = true;
                  setNote(e.target.value);
                }}
                className="min-h-9"
              />
            </div>
          )}
          {q.allowAttachments && !optionOnly && (
            <div>
              <input ref={fileRef} type="file" multiple className="sr-only" id={`${uid}-files`} onChange={(e) => onFiles(e.target.files)} />
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Paperclip aria-hidden />}
                {t("question.attach")}
              </Button>
            </div>
          )}
          {!optionOnly && <AttachmentList ids={attachments} nodeById={nodeById} onRemove={(id) => { dirty.current = true; setAttachments((a) => a.filter((x) => x !== id)); }} />}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button type="button" onClick={submit} disabled={submitting || uploading}>
              {submitting && <Loader2 className="animate-spin" aria-hidden />}
              {q.status === "answered" ? t("question.resubmit") : t("question.submit")}
            </Button>
            {q.status === "answered" && (
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                {t("common.cancel")}
              </Button>
            )}
            {draftSavedAt && q.status === "open" && (
              <span className="text-xs text-muted-foreground" aria-live="polite">
                {t("question.draftSaved")}
              </span>
            )}
          </div>
        </div>
      ) : q.answer ? (
        <div className="mt-3 rounded-md border bg-muted/40 p-3">
          <p className="whitespace-pre-wrap text-sm">{valueToText(t, q, q.answer.value)}</p>
          <AttachmentList ids={q.answer.attachmentIds} nodeById={nodeById} />
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>
              {t("question.answeredBy", { name: answeredBy?.name ?? q.answer?.answeredByName ?? "—" })}
              {q.answer.simulated && <span className="ml-1.5 rounded bg-muted px-1 text-[10px]">{t("common.simulated")}</span>}
            </span>
            {q.status === "locked" ? (
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3" aria-hidden />
                {t("question.lockedHint")}
              </span>
            ) : q.status === "answered" && canAnswer ? (
              <span>{t("question.answeredHint")}</span>
            ) : null}
            {q.status === "answered" && pendingAttachments && <span>{t("question.waitingAttachments")}</span>}
          </div>
          {q.status === "answered" && canAnswer && (
            <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => setEditing(true)}>
              {t("question.editAnswer")}
            </Button>
          )}
        </div>
      ) : q.status === "open" && mayAnswer && cardWaits ? (
        <div className="mt-3 space-y-2">
          <p role="status" className="flex items-start gap-2 rounded-md border border-warning/25 bg-warning-soft px-3 py-2 text-sm">
            <Lock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            {t("question.blockedByCard")}
          </p>
          {q.recommended && (
            <p className="rounded-md border border-primary/15 bg-info-soft px-3 py-2 text-xs text-accent-foreground">
              <Sparkles className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
              <span className="font-medium">{t("question.suggested")}:</span> {valueToText(t, q, q.recommended)}
            </p>
          )}
        </div>
      ) : q.status === "closed" ? (
        <p className="mt-3 text-sm text-muted-foreground">{t("question.closed")}</p>
      ) : !canAnswer && !ws.historical ? (
        assigned ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("errors.permission")}</p>
        ) : (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-md border border-dashed border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {t("question.cannotAnswer", { names: q.assigneeIds.map((u) => userById(u)?.name ?? u).join(", ") })}
          </p>
        )
      ) : null}
    </div>
  );
}

function QuestionStatusPill({ q }: { q: Question }) {
  const { t } = useI18n();
  const map = {
    open: { cls: "bg-warning-soft text-warning", label: t("question.awaiting") },
    answered: { cls: "bg-info-soft text-accent-foreground", label: t("waiting.statusAnswered") },
    locked: { cls: "bg-muted text-muted-foreground", label: t("waiting.statusAnswered") },
    closed: { cls: "bg-muted text-muted-foreground", label: t("question.closed") },
  }[q.status];
  return <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", map.cls)}>{map.label}</span>;
}

function AnswerInput({
  q,
  value,
  onChange,
  uid,
  invalid,
}: {
  q: Question;
  value?: AnswerValue;
  onChange: (v: AnswerValue | undefined) => void;
  uid: string;
  invalid: boolean;
}) {
  const { t } = useI18n();
  switch (q.type) {
    case "free_text":
      return (
        <div>
          <Label htmlFor={`${uid}-text`} className="mb-1 text-xs text-muted-foreground">
            {t("question.answerHere")}
          </Label>
          <Textarea
            id={`${uid}-text`}
            rows={3}
            aria-invalid={invalid || undefined}
            value={value?.type === "free_text" ? value.text : ""}
            onChange={(e) => onChange({ type: "free_text", text: e.target.value })}
          />
        </div>
      );
    case "yes_no":
      return (
        <RadioGroup
          aria-label={t("question.answerHere")}
          aria-invalid={invalid || undefined}
          value={value?.type === "yes_no" ? String(value.value) : ""}
          onValueChange={(v) => onChange({ type: "yes_no", value: v === "true" })}
          className="flex gap-2"
        >
          {[true, false].map((b) => (
            <Label
              key={String(b)}
              htmlFor={`${uid}-${b}`}
              className="flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent"
            >
              <RadioGroupItem id={`${uid}-${b}`} value={String(b)} />
              {b ? t("common.yes") : t("common.no")}
            </Label>
          ))}
        </RadioGroup>
      );
    case "single_choice":
      return (
        <RadioGroup
          aria-label={t("question.answerHere")}
          aria-invalid={invalid || undefined}
          value={value?.type === "single_choice" ? value.optionId : ""}
          onValueChange={(v) => onChange({ type: "single_choice", optionId: v })}
          className="gap-1.5"
        >
          {q.options?.map((o) => (
            <Label
              key={o.id}
              htmlFor={`${uid}-${o.id}`}
              className="flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 font-normal has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent"
            >
              <RadioGroupItem id={`${uid}-${o.id}`} value={o.id} className="mt-0.5" />
              <OptionText option={o} />
            </Label>
          ))}
        </RadioGroup>
      );
    case "multi_choice": {
      const selected = value?.type === "multi_choice" ? value.optionIds : [];
      return (
        <fieldset aria-invalid={invalid || undefined} className="space-y-1.5">
          <legend className="sr-only">{t("question.answerHere")}</legend>
          {q.options?.map((o) => (
            <Label
              key={o.id}
              htmlFor={`${uid}-${o.id}`}
              className="flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 font-normal has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent"
            >
              <Checkbox
                id={`${uid}-${o.id}`}
                checked={selected.includes(o.id)}
                onCheckedChange={(c) =>
                  onChange({
                    type: "multi_choice",
                    optionIds: c ? [...selected, o.id] : selected.filter((x) => x !== o.id),
                    note: value?.type === "multi_choice" ? value.note : undefined,
                  })
                }
                className="mt-0.5"
              />
              <OptionText option={o} />
            </Label>
          ))}
        </fieldset>
      );
    }
  }
}

function AttachmentList({
  ids,
  nodeById,
  onRemove,
}: {
  ids: string[];
  nodeById: (id: string) => InputNode | undefined;
  onRemove?: (id: string) => void;
}) {
  const { t } = useI18n();
  const ws = useWorkspace();
  if (!ids.length) return null;
  return (
    <ul className="mt-2 space-y-1" aria-label={t("question.attachments")}>
      {ids.map((id) => {
        const n = nodeById(id);
        return (
          <li key={id} className="flex items-center gap-2 text-sm">
            <Paperclip className="size-3.5 text-muted-foreground" aria-hidden />
            {n ? (
              <Link href={ws.inputHref(id)} className="truncate text-primary hover:underline">
                {n.name}
              </Link>
            ) : (
              <Link href={ws.inputHref(id)} className="truncate text-muted-foreground line-through">
                {t("viewer.unavailable")}
              </Link>
            )}
            {n?.processing === "not_ready" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin" aria-hidden />
                {t("deliverables.notReady")}
              </span>
            )}
            {n?.processing === "ready" && <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] text-success">{t("deliverables.ready")}</span>}
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(id)}
                aria-label={t("question.removeAttachment", { name: n?.name ?? id })}
                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The prompt without its first line when that line is already the card's title
 * (#180): Org Brain's question text starts with "Closure: question 1 of 2".
 */
export function promptBody(q: Pick<Question, "title" | "prompt">): string {
  const [first, ...rest] = q.prompt.split("\n");
  return first === q.title ? rest.join("\n").trim() : q.prompt;
}

/** An option's label, the phase agent's verdict, its description and any warning (org-brain #586), as Slack shows them. */
function OptionText({ option }: { option: QuestionOption }) {
  const { t } = useI18n();
  const { verdict, description, warning } = option;
  // A label that already says "(Recommended)" needs no second badge.
  // A "good if" description that already states its condition ("Better if …") needs no "Good if" badge.
  const selfConditioned = verdict === "good_if" && !!description && /^(good|better) if/i.test(description);
  const showVerdict = verdict && !selfConditioned && !(verdict === "recommended" && /\(recommended\)/i.test(option.label));
  return (
    <span className="min-w-0">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="text-sm font-medium">{option.label}</span>
        {showVerdict && (
          <span
            className={cn(
              "rounded-full px-1.5 py-px text-[11px] font-medium",
              verdict === "recommended" && "bg-success-soft text-success",
              verdict === "good_if" && "bg-muted text-muted-foreground",
              verdict === "not_recommended" && "bg-danger-soft text-destructive",
            )}
          >
            {t(`question.verdict.${verdict}`)}
          </span>
        )}
      </span>
      {description && (
        <span className="block text-xs text-muted-foreground">
          {verdict === "good_if" && !showVerdict && !/^(good|better) if/i.test(description) ? t("question.goodIf", { text: description }) : description}
        </span>
      )}
      {warning && (
        <span className="mt-0.5 flex items-start gap-1 text-xs text-warning">
          <TriangleAlert className="mt-px size-3 shrink-0" aria-hidden />
          <span>
            <span className="sr-only">{t("question.warning")}: </span>
            {warning}
          </span>
        </span>
      )}
    </span>
  );
}
