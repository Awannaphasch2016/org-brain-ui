"use client";

import Link from "next/link";
import { Markdown } from "@/components/common/markdown";
import { useRouter } from "next/navigation";
import { useCallback, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FilePen,
  ChevronDown,
  FileText,
  Info,
  Loader2,
  PackageCheck,
  RotateCcw,
  UserCheck,
  UserX,
  XCircle,
} from "lucide-react";
import { STAGE_KEYS, type DocumentSummary, type Review, type ReviewStatus, type ReviewerContext, type VerificationOutcome } from "@/domain/types";
import { useI18n, type TFunction } from "@/i18n";
import { useServices } from "@/services/provider";
import { hasErrorReason } from "@/services/errors";
import { newIdempotencyKey } from "@/services/idempotency";
import { useProjectLive } from "@/hooks/use-live";
import { useSession } from "@/components/app/session";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorMessage } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const OUTCOME: Record<VerificationOutcome, { Icon: typeof Info; cls: string }> = {
  running: { Icon: Loader2, cls: "animate-spin text-muted-foreground motion-reduce:animate-none" },
  pass: { Icon: CheckCircle2, cls: "text-success" },
  warning: { Icon: AlertTriangle, cls: "text-warning" },
  fail: { Icon: XCircle, cls: "text-destructive" },
  info: { Icon: Info, cls: "text-muted-foreground" },
};

const STATUS_CLS: Record<ReviewStatus, string> = {
  pending: "bg-warning-soft text-warning",
  approved: "bg-success-soft text-success",
  revision_requested: "bg-info-soft text-accent-foreground",
  draft_rejected: "bg-info-soft text-accent-foreground",
  rejected: "bg-danger-soft text-destructive",
  superseded: "bg-muted text-muted-foreground",
  unknown: "bg-muted text-muted-foreground",
};

type DecisionMode = "revision" | "rejectDraft" | "reject";

/**
 * One idempotency key per decision (D8): every press of the same decision on the
 * same card sends the same key until that press fails, so a double click or a
 * retry is recorded once.
 */
function useDecisionKeys() {
  const keys = useRef<Partial<Record<DecisionMode | "approve", string>>>({});
  return {
    keyFor: (action: DecisionMode | "approve") => (keys.current[action] ??= newIdempotencyKey()),
    release: (action: DecisionMode | "approve") => {
      delete keys.current[action];
    },
  };
}

/** Scrolls to a card on this page and briefly highlights it, or opens the stage it belongs to. */
export function useGoToCard() {
  const services = useServices();
  const router = useRouter();
  return useCallback(
    async (reviewId: string) => {
      const el = document.getElementById(`r-${reviewId}`);
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.focus({ preventScroll: true });
        el.classList.remove("flash-focus");
        void el.offsetWidth;
        el.classList.add("flash-focus");
        return;
      }
      const r = await services.approvals.get(reviewId);
      router.push(`/projects/${r.projectId}/stages/${r.stage}?review=${r.id}`);
    },
    [services, router],
  );
}

const isClosedCard = (e: unknown) => hasErrorReason(e, "card_closed") || hasErrorReason(e, "card_replaced");

/** Slack's wording for a decision on a card that is no longer open, with a way to the newest card when there is one. */
function toastClosedCard(t: TFunction, e: unknown, goToCard: (id: string) => void) {
  const newest = isClosedCard(e) ? e.details?.newestCardId : undefined;
  toast.error(t("errors.cardClosed"), newest ? { action: { label: t("review.goToNewest"), onClick: () => goToCard(newest) } } : undefined);
}

export function ReviewCard({ review: r }: { review: Review }) {
  const { t, stageName } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { userById } = useSession();
  const uid = useId();
  const [dialog, setDialog] = useState<DecisionMode | null>(null);
  const [busy, setBusy] = useState(false);
  const keys = useDecisionKeys();
  const goToCard = useGoToCard();

  const { data } = useProjectLive<{ ctx: ReviewerContext; docs: DocumentSummary[] }>(
    ws.projectId,
    async () => {
      const [ctx, docs] = await Promise.all([services.approvals.getReviewerContext(r.id), services.documents.list(ws.projectId)]);
      return { ctx, docs };
    },
    [r.id],
    ["review.updated", "documents.updated", "project.updated"],
  );
  const ctx = data?.ctx;
  const docTitle = (id: string) => data?.docs.find((d) => d.id === id)?.title ?? id;
  const canDecide = Boolean(ctx?.canDecide) && !ws.historical;
  const isClosure = r.kind === "closure";
  // What Approve does next, on the steps where it does more than start the next step.
  const approveNote = isClosure ? t("review.closureNote") : r.stage === "iss" ? t("review.issNote") : r.stage === "rel" ? t("review.releaseNote") : null;
  const block = r.approveBlockedBy;
  const stageIdx = STAGE_KEYS.indexOf(r.stage);
  // D11: after Approve, the approval is recorded before the next step starts.
  // D12: approving Testing with an open major or critical defect starts a defect-fix build.
  const fixLoop = r.stage === "tst" && (r.defects ?? []).some((d) => d.severity !== "minor");
  const dueItems = r.openItems.filter((i) => STAGE_KEYS.indexOf(i.dueBy) <= stageIdx);

  const nameList = (ids: string[]) => ids.map((u) => userById(u)?.name ?? u).join(", ");
  const stillToApprove = r.eligibleReviewerIds.filter((u) => !r.decisions.some((d) => d.userId === u));
  const waitsForPerson = r.status === "pending" && !ws.historical && Boolean(ctx);

  const approve = async () => {
    setBusy(true);
    try {
      await services.approvals.approve(r.id, { idempotencyKey: keys.keyFor("approve") });
    } catch (e) {
      keys.release("approve");
      if (isClosedCard(e)) toastClosedCard(t, e, goToCard);
      else toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      id={`r-${r.id}`}
      tabIndex={-1}
      aria-labelledby={`${uid}-title`}
      className={cn(
        "rounded-xl border bg-background shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
        r.status === "pending" && "border-primary/30 ring-1 ring-primary/10",
        r.status === "rejected" && "border-destructive/30",
      )}
    >
      <header className="flex items-center gap-2 border-b px-4 py-3">
        {isClosure ? <PackageCheck className="size-4 text-primary" aria-hidden /> : <ClipboardCheck className="size-4 text-primary" aria-hidden />}
        <h3 id={`${uid}-title`} className="text-sm font-semibold">
          {isClosure ? t("review.closureTitle") : t("review.title")}
        </h3>
        <span className="text-xs text-muted-foreground">{t("review.round", { n: r.round })}</span>
        <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_CLS[r.status])}>{t(`review.${r.status}`)}</span>
      </header>

      <div className="space-y-4 p-4">
        <p className="text-sm">{r.summary}</p>

        {r.changesSinceLastRound.length > 0 && (
          <div className="rounded-md border border-primary/20 bg-info-soft p-3">
            <h4 className="text-xs font-semibold text-accent-foreground">{t("review.changes")}</h4>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
              {r.changesSinceLastRound.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}

        {r.requiredDocumentIds.length > 0 && (
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("review.deliverables")}</h4>
            <ul className="divide-y rounded-md border">
              {r.requiredDocumentIds.map((d) => (
              <li key={d}>
                <Link href={ws.documentHref(d)} className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/60">
                  <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{docTitle(d)}</span>
                  {r.changedDocumentIds.includes(d) && (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">{t("review.changed")}</span>
                  )}
                </Link>
              </li>
              ))}
            </ul>
          </div>
        )}

        {r.facts && r.facts.length > 0 && (
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("review.facts")}</h4>
            <dl className="grid grid-cols-[minmax(0,auto)_1fr] gap-x-4 gap-y-1.5 rounded-md border px-3 py-2 text-sm">
              {r.facts.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-muted-foreground">{f.label}</dt>
                  <dd className="min-w-0 break-words">
                    {f.url ? (
                      <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                        {f.value}
                        <ExternalLink className="size-3" aria-hidden />
                      </a>
                    ) : (
                      f.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {r.document && (
          <details className="group rounded-md border" data-testid="review-document">
            <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium hover:bg-muted/60">
              <FileText className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t("review.readDocument", { title: r.document.title })}</span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="max-h-[28rem] overflow-y-auto border-t px-4 py-3 text-sm">
              <Markdown>{r.document.text}</Markdown>
            </div>
          </details>
        )}

        {r.featureIssues && (
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("review.featureIssues")}</h4>
            <table className="w-full overflow-hidden rounded-md border text-sm">
              <caption className="sr-only">{t("review.featureIssues")}</caption>
              <tbody className="divide-y">
                {r.featureIssues.map((i) => (
                  <tr key={i.id} className="align-top">
                    <th scope="row" className="w-20 px-3 py-2 text-left font-mono text-xs font-medium">
                      {i.id}
                    </th>
                    <td className="px-2 py-2">
                      <div>{i.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {i.component} · {i.requirementIds.join(", ")}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {r.uatScenarios && (
          <div>
            <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("review.uatScenarios")}</h4>
            <table className="w-full overflow-hidden rounded-md border text-sm">
              <caption className="sr-only">{t("review.uatScenarios")}</caption>
              <tbody className="divide-y">
                {r.uatScenarios.map((s) => (
                  <tr key={s.id} className="align-top">
                    <th scope="row" className="w-16 px-3 py-2 text-left font-mono text-xs font-medium">
                      {s.id}
                    </th>
                    <td className="px-2 py-2">
                      <div>{s.title}</div>
                      <div className="text-xs text-muted-foreground">{s.requirementId}{s.reason ? ` · ${s.reason}` : ""}</div>
                      {s.evidenceDocumentIds.map((e) => (
                        <Link key={e} href={ws.documentHref(e)} className="mt-0.5 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                          <FileText className="size-3" aria-hidden />
                          {t("review.evidence")}
                        </Link>
                      ))}
                    </td>
                    <td className="w-28 px-3 py-2 text-right">
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
                          s.status === "passed" && "bg-success-soft text-success",
                          s.status === "failed" && "bg-danger-soft text-destructive",
                          s.status === "not_tested" && "bg-muted text-muted-foreground",
                        )}
                      >
                        {s.status === "passed" ? t("review.passed") : s.status === "failed" ? t("review.failed") : t("review.notTested")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("review.verification")}</h4>
          <ul className="space-y-1.5">
            {r.verification.map((v) => {
              const o = OUTCOME[v.outcome];
              return (
                <li key={v.id} className="flex items-start gap-2 text-sm">
                  <o.Icon className={cn("mt-0.5 size-4 shrink-0", o.cls)} aria-label={v.outcome} />
                  <span className="min-w-0">
                    {v.label}
                    {v.detail && <span className="text-muted-foreground"> — {v.detail}</span>}
                    {v.url && (
                      <a href={v.url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-primary hover:underline">
                        <ExternalLink className="size-3" aria-hidden />
                      </a>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {r.independentReview === false && (
          <p className="text-xs text-muted-foreground" data-testid="no-independent-review">
            {t("review.noIndependentReview")}
          </p>
        )}

        {r.revisionNotDelivered && (
          <p className="rounded-md border border-warning/25 bg-warning-soft px-3 py-2 text-sm" role="status" data-testid="revision-not-delivered">
            {t("review.revisionNotDelivered")}
          </p>
        )}

        {r.openItems.length > 0 && (
          <div className="rounded-md border border-warning/25 bg-warning-soft p-3">
            <h4 className="text-xs font-semibold text-warning">{t("review.openItems")}</h4>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
              {r.openItems.map((i) => (
                <li key={i.id}>
                  {i.text} <span className="text-xs text-muted-foreground">· {t("review.dueBy", { stage: stageName(i.dueBy) })}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {r.defects && r.defects.length > 0 && (
          <div className="rounded-md border border-destructive/20 bg-danger-soft p-3">
            <h4 className="text-xs font-semibold text-destructive">{t("review.defects")}</h4>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
              {r.defects.map((d) => (
                <li key={d.id}>
                  <span className="font-medium">{d.id}</span> · {t(`review.severity.${d.severity}`)} — {d.title}
                </li>
              ))}
            </ul>
            {fixLoop && (
              <p className="mt-1.5 text-xs font-medium text-destructive">{r.status === "approved" ? t("review.approvedWithDefects") : t("review.defectsNote")}</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3">
          {/* GT-05: as Slack's card, a step every approver must approve shows its count; only current approvers count (CD-045). */}
          {r.policy === "all" && r.eligibleReviewerIds.length >= 2 ? (
            <span className="text-xs font-medium text-muted-foreground" data-testid="review-approval-count">
              {t("review.approvalCount", {
                n: r.eligibleReviewerIds.filter((u) => r.decisions.some((d) => d.userId === u && d.decision === "approved")).length,
                m: r.eligibleReviewerIds.length,
              })}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">{r.policy === "all" ? t("review.policyAll") : t("review.policyAny")}</span>
          )}
          <ul className="flex flex-wrap items-center gap-3" aria-label={t("review.reviewers")}>
            {r.eligibleReviewerIds.map((u) => {
              const d = r.decisions.find((x) => x.userId === u);
              const user = userById(u);
              return (
                <li key={u} className="flex items-center gap-1.5 text-xs">
                  <UserAvatar user={user} size="xs" />
                  <span>{user?.name}</span>
                  <span
                    className={cn(
                      "font-medium",
                      !d && "text-muted-foreground",
                      d?.decision === "approved" && "text-success",
                      (d?.decision === "revision_requested" || d?.decision === "draft_rejected") && "text-warning",
                      d?.decision === "rejected" && "text-destructive",
                    )}
                  >
                    {d ? t(`review.${d.decision}`) : t("review.pending")}
                  </span>
                  {d?.simulated && <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">{t("review.simulatedReviewer")}</span>}
                </li>
              );
            })}
          </ul>
        </div>

        {r.decisions.filter((d) => d.decision !== "approved" && d.reason).map((d) => (
          <blockquote
            key={d.userId}
            className={cn(
              "rounded-md border-l-4 px-3 py-2 text-sm",
              d.decision === "rejected" ? "border-destructive/40 bg-danger-soft" : "border-primary/30 bg-info-soft",
            )}
          >
            <span className="font-medium">{userById(d.userId)?.name}:</span> {d.reason}
          </blockquote>
        ))}

        {r.status === "rejected" && <p className="text-sm font-medium text-destructive">{t("review.rejectedNote")}</p>}

        {r.status === "superseded" && r.replacedById && (
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {t("review.replacedBy")}
            <button type="button" onClick={() => goToCard(r.replacedById!)} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              <ArrowDown className="size-3.5" aria-hidden />
              {t("review.goToNewest")}
            </button>
          </p>
        )}

        {/* D10: who can act on this card, in place of Slack's /help. */}
        {waitsForPerson && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            {canDecide ? <UserCheck className="size-4 shrink-0 text-success" aria-hidden /> : <UserX className="size-4 shrink-0" aria-hidden />}
            {canDecide
              ? ctx?.myDecision
                ? t("review.approveToFinish")
                : block
                  ? // Approve is disabled while something blocks it: say so, not "You can approve" (#122).
                    t(block.reason === "open_items" ? "review.canApproveAfterItems" : "review.canApproveAfterChecks")
                  : t("review.canApproveStep")
              : ctx?.myDecision
                ? stillToApprove.length > 0
                  ? t("review.stillToApprove", { names: nameList(stillToApprove) })
                  : t("review.youApproved")
                : (stillToApprove.length > 0 ? stillToApprove : r.eligibleReviewerIds).length > 0
                  ? t("review.cannotApproveStep", { names: nameList(stillToApprove.length > 0 ? stillToApprove : r.eligibleReviewerIds) })
                  : t("review.nobodyCanApprove")}
          </p>
        )}

        {canDecide && (
          <div className="space-y-2">
            {approveNote && <p className="text-xs text-muted-foreground">{approveNote}</p>}
            {block?.reason === "checks_running" && (
              <p id={`${uid}-hint`} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
                {t("review.checksRunning", { detail: block.detail })}
              </p>
            )}
            {block?.reason === "checks_failed" && (
              <p id={`${uid}-hint`} className="text-xs text-destructive" role="status">
                {(r.autoFixesLeft ?? 0) > 0 ? t("review.checkFailed", { name: block.detail }) : t("review.checkFailedNoRetry", { name: block.detail })}
              </p>
            )}
            {block?.reason === "open_items" && (
              <div id={`${uid}-hint`} className="text-xs text-warning">
                <p>{t("review.openItemsDue", { n: block.detail })}</p>
                <ul className="mt-0.5 list-disc pl-5">
                  {dueItems.map((i) => (
                    <li key={i.id}>{i.text}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {block?.reason !== "checks_failed" && (
                <Button onClick={approve} disabled={!r.canApprove || busy} aria-describedby={block ? `${uid}-hint` : undefined}>
                  {busy ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
                  {isClosure ? t("review.approveClosure") : fixLoop ? t("review.approveWithDefects") : t("review.approve")}
                </Button>
              )}
              <Button variant="outline" onClick={() => setDialog("revision")} disabled={busy}>
                <RotateCcw aria-hidden />
                {t("review.requestRevision")}
              </Button>
              {/* As in Slack, the Project plan card offers Reject draft in place of Reject. */}
              {r.allowsRejectDraft ? (
                <Button variant="outline" onClick={() => setDialog("rejectDraft")} disabled={busy}>
                  <FilePen aria-hidden />
                  {t("review.rejectDraft")}
                </Button>
              ) : (
                <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => setDialog("reject")} disabled={busy}>
                  <XCircle aria-hidden />
                  {t("review.reject")}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
      <DecisionDialog mode={dialog} onClose={() => setDialog(null)} reviewId={r.id} onClosedCard={(e) => toastClosedCard(t, e, goToCard)} />
    </section>
  );
}

const DIALOG = {
  revision: { title: "review.revisionTitle", description: "review.revisionDescription", confirm: "review.confirmRevision", required: true },
  rejectDraft: { title: "review.rejectDraftTitle", description: "review.rejectDraftDescription", confirm: "review.confirmRejectDraft", required: true },
  reject: { title: "review.rejectTitle", description: "review.rejectDescription", confirm: "review.confirmReject", required: true },
} as const;

/** Reason dialog for Request revision, Reject draft and the terminal Reject. */
function DecisionDialog({
  mode,
  onClose,
  reviewId,
  onClosedCard,
}: {
  mode: DecisionMode | null;
  onClose: () => void;
  reviewId: string;
  onClosedCard: (e: unknown) => void;
}) {
  const { t } = useI18n();
  const services = useServices();
  const keys = useDecisionKeys();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  // Keep the last mode while the dialog animates closed.
  const [shown, setShown] = useState<DecisionMode>("revision");
  if (mode && mode !== shown) setShown(mode);
  const copy = DIALOG[mode ?? shown];

  const close = () => {
    onClose();
    setReason("");
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = mode ?? shown;
    if (copy.required && !reason.trim()) return setError(t("review.reasonRequired"));
    setBusy(true);
    const options = { idempotencyKey: keys.keyFor(m) };
    try {
      if (m === "revision") await services.approvals.requestRevision(reviewId, reason, options);
      else if (m === "rejectDraft") await services.approvals.rejectDraft(reviewId, reason.trim() || undefined, options);
      else await services.approvals.reject(reviewId, reason, options);
      close();
    } catch (err) {
      keys.release(m);
      if (isClosedCard(err)) {
        close();
        onClosedCard(err);
      } else setError(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={mode !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{t(copy.title)}</DialogTitle>
            <DialogDescription>{t(copy.description)}</DialogDescription>
          </DialogHeader>
          <div className="my-4">
            <Label htmlFor={id} className="mb-1.5">
              {copy.required ? t("review.reason") : t("review.reasonOptional")}
            </Label>
            <Textarea
              id={id}
              rows={4}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? `${id}-err` : undefined}
              required={copy.required}
            />
            {error && (
              <p id={`${id}-err`} role="alert" className="mt-1 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant={(mode ?? shown) === "reject" ? "destructive" : "default"} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {t(copy.confirm)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
