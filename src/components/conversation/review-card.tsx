"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  CircleCheck,
  ClipboardCheck,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  PackageCheck,
  XCircle,
} from "lucide-react";
import type { DocumentSummary, Review, ReviewerContext, VerificationOutcome } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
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
  pass: { Icon: CheckCircle2, cls: "text-success" },
  warning: { Icon: AlertTriangle, cls: "text-warning" },
  fail: { Icon: XCircle, cls: "text-destructive" },
  info: { Icon: Info, cls: "text-muted-foreground" },
};

export function ReviewCard({ review: r }: { review: Review }) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { userById } = useSession();
  const uid = useId();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [busy, setBusy] = useState(false);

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
  const opened = r.requiredDocumentIds.filter((d) => ctx?.openedDocumentIds.includes(d)).length;
  const allOpened = opened === r.requiredDocumentIds.length;
  const canDecide = Boolean(ctx?.canDecide) && !ws.historical;
  const isHandoff = r.kind === "handoff";

  const approve = async () => {
    setBusy(true);
    try {
      await services.approvals.approve(r.id);
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  const statusCls = {
    pending: "bg-warning-soft text-warning",
    approved: "bg-success-soft text-success",
    rejected: "bg-danger-soft text-destructive",
    superseded: "bg-muted text-muted-foreground",
  }[r.status];

  return (
    <section
      id={`r-${r.id}`}
      tabIndex={-1}
      aria-labelledby={`${uid}-title`}
      className={cn(
        "rounded-xl border bg-background shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
        r.status === "pending" && "border-primary/30 ring-1 ring-primary/10",
      )}
    >
      <header className="flex items-center gap-2 border-b px-4 py-3">
        {isHandoff ? <PackageCheck className="size-4 text-primary" aria-hidden /> : <ClipboardCheck className="size-4 text-primary" aria-hidden />}
        <h3 id={`${uid}-title`} className="text-sm font-semibold">
          {isHandoff ? t("review.handoffTitle") : t("review.title")}
        </h3>
        <span className="text-xs text-muted-foreground">{t("review.round", { n: r.round })}</span>
        <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", statusCls)}>{t(`review.${r.status}`)}</span>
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

        <div>
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("review.deliverables")}</h4>
          <ul className="divide-y rounded-md border">
            {r.requiredDocumentIds.map((d) => {
              const isOpened = ctx?.openedDocumentIds.includes(d);
              const changed = r.changedDocumentIds.includes(d);
              return (
                <li key={d}>
                  <Link href={ws.documentHref(d)} className="flex items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted/60">
                    <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{docTitle(d)}</span>
                    {changed && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">{t("review.changed")}</span>}
                    {r.status === "pending" &&
                      (isOpened ? (
                        <span className="inline-flex items-center gap-1 text-xs text-success">
                          <CircleCheck className="size-3.5" aria-hidden />
                          {t("review.opened")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Circle className="size-3.5" aria-hidden />
                          {t("review.notOpened")}
                        </span>
                      ))}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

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

        {r.unresolvedIssues.length > 0 && (
          <div className="rounded-md border border-warning/25 bg-warning-soft p-3">
            <h4 className="text-xs font-semibold text-warning">{t("review.issues")}</h4>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
              {r.unresolvedIssues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3">
          <span className="text-xs text-muted-foreground">{r.policy === "all" ? t("review.policyAll") : t("review.policyAny")}</span>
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

        {r.decisions.filter((d) => d.decision === "rejected" && d.reason).map((d) => (
          <blockquote key={d.userId} className="rounded-md border-l-4 border-destructive/40 bg-danger-soft px-3 py-2 text-sm">
            <span className="font-medium">{userById(d.userId)?.name}:</span> {d.reason}
          </blockquote>
        ))}

        {ctx?.myDecision && r.status === "pending" && (
          <p className="text-sm text-muted-foreground">{ctx.myDecision.decision === "approved" ? t("review.youApproved") : t("review.youRejected")}</p>
        )}

        {canDecide && (
          <div className="space-y-2">
            {isHandoff && <p className="text-xs text-muted-foreground">{t("review.handoffNote")}</p>}
            {!allOpened && (
              <p id={`${uid}-hint`} className="text-xs text-warning">
                {t("review.mustOpen", { opened, total: r.requiredDocumentIds.length })}
              </p>
            )}
            <div className="flex gap-2">
              <Button onClick={approve} disabled={!allOpened || busy} aria-describedby={!allOpened ? `${uid}-hint` : undefined}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
                {isHandoff ? t("review.approveHandoff") : t("review.approve")}
              </Button>
              <Button variant="outline" onClick={() => setRejectOpen(true)} disabled={busy}>
                <XCircle aria-hidden />
                {t("review.reject")}
              </Button>
            </div>
          </div>
        )}
      </div>
      <RejectDialog open={rejectOpen} onOpenChange={setRejectOpen} reviewId={r.id} />
    </section>
  );
}

function RejectDialog({ open, onOpenChange, reviewId }: { open: boolean; onOpenChange: (o: boolean) => void; reviewId: string }) {
  const { t } = useI18n();
  const services = useServices();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setError(t("review.reasonRequired"));
    setBusy(true);
    try {
      await services.approvals.reject(reviewId, reason);
      onOpenChange(false);
      setReason("");
    } catch (err) {
      setError(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{t("review.rejectTitle")}</DialogTitle>
            <DialogDescription>{t("review.rejectDescription")}</DialogDescription>
          </DialogHeader>
          <div className="my-4">
            <Label htmlFor={id} className="mb-1.5">
              {t("review.reason")}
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
              required
            />
            {error && (
              <p id={`${id}-err`} role="alert" className="mt-1 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {t("review.confirmReject")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
