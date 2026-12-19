"use client";

import Link from "next/link";
import { createContext, useContext, useId, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Copy, GitBranch, Link2, ListChecks, Loader2, Lock, Send, Users, Settings2 } from "lucide-react";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProject } from "@/components/project/project-context";
import { useSession } from "@/components/app/session";
import { UserAvatar } from "@/components/common/user-avatar";
import { ErrorState, errorMessage } from "@/components/common/states";
import { useLive } from "@/hooks/use-live";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ServiceError, hasErrorReason, isServiceError } from "@/services/errors";
import { Checkbox } from "@/components/ui/checkbox";
import { canApproveStep } from "@/domain/setup";
import {
  JOB_ROLES,
  STAGE_KEYS,
  type ApprovalPolicy,
  type InvitationLink,
  type JobRole,
  type PersonOnlySteps,
  type SlackSignInLinksResult,
  type StageKey,
  type UserId,
} from "@/domain/types";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "general", Icon: Settings2 },
  { id: "members", Icon: Users },
  { id: "approvals", Icon: ListChecks },
  { id: "repositories", Icon: GitBranch },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

export function SettingsPage() {
  const { t } = useI18n();
  const { project, readOnly, can } = useProject();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  if (!can("settings.view")) return <ErrorState error={new ServiceError("permission", "settings.view")} className="flex-1" />;
  const section = (SECTIONS.find((s) => s.id === params.get("section"))?.id ?? "general") as Section;

  return (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b bg-background px-3 py-3 md:gap-3 md:px-5">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/projects/${project.id}/stages/${project.currentStage}`}>
            <ArrowLeft aria-hidden />
            <span className="max-md:sr-only">{t("viewer.backToWorkspace")}</span>
          </Link>
        </Button>
        <div className="h-6 w-px bg-border" aria-hidden />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{t("settings.title")}</h1>
          <p className="truncate text-xs text-muted-foreground">{project.name}</p>
        </div>
        <StatusBadge status={project.status} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav aria-label={t("settings.title")} className="shrink-0 border-b bg-surface p-2 md:w-56 md:border-r md:border-b-0 md:p-3">
          <ul className="flex gap-1 overflow-x-auto md:block md:space-y-0.5">
            {SECTIONS.map(({ id, Icon }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={section === id ? "page" : undefined}
                  onClick={() => router.replace(`${pathname}?section=${id}`, { scroll: false })}
                  className={cn(
                    "flex w-full items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
                    section === id && "bg-accent font-medium text-accent-foreground hover:bg-accent",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {t(`settings.${id}`)}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-surface outline-none">
          <div className="mx-auto max-w-3xl px-3 py-4 md:px-8 md:py-8">
            {readOnly && (
              <p className="mb-6 flex items-center gap-2 rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground" role="status">
                <Lock className="size-4" aria-hidden />
                {t("settings.readOnlyProject")}
              </p>
            )}
            {section === "general" && <GeneralSection />}
            {section === "members" && <MembersSection />}
            {section === "approvals" && <ApprovalsSection />}
            {section === "repositories" && <RepositoriesSection />}
          </div>
        </main>
      </div>
    </>
  );
}

export function Card({ title, description, children, tone }: { title: string; description?: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-background p-4 md:p-6", tone === "danger" && "border-destructive/30")}>
      <h2 className={cn("text-base font-semibold", tone === "danger" && "text-destructive")}>{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function GeneralSection() {
  const { t } = useI18n();
  const { project, can } = useProject();
  const services = useServices();
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const cancellable = can("project.cancel") && !["completed", "cancelled", "rejected"].includes(project.status);

  return (
    <div className="space-y-6">
      <Card title={t("settings.general")}>
        <dl className="grid gap-y-1 text-sm sm:grid-cols-[180px_1fr] sm:gap-y-3">
          <dt className="text-muted-foreground">{t("settings.projectName")}</dt>
          <dd className="font-medium">{project.name}</dd>
          <dt className="text-muted-foreground">{t("settings.description")}</dt>
          <dd>{project.description || "—"}</dd>
          <dt className="text-muted-foreground">{t("settings.approvalPolicy")}</dt>
          <dd>
            {t("settings.policyPerStep")}
          </dd>
        </dl>
      </Card>
      {cancellable && (
        <Card title={t("settings.dangerZone")} description={t("settings.cancelHint")} tone="danger">
          <Button variant="destructive" onClick={() => setOpen(true)}>
            {t("settings.cancelButton")}
          </Button>
        </Card>
      )}
      <AlertDialog open={open} onOpenChange={(o) => (setOpen(o), setConfirmText(""))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("settings.cancelTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("settings.cancelHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <div>
            <Label htmlFor={id} className="mb-1.5">
              {t("settings.cancelConfirmLabel")}: <span className="font-semibold">{project.name}</span>
            </Label>
            <Input id={id} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={confirmText.trim() !== project.name || busy}
              onClick={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await services.projects.cancel(project.id);
                  toast.success(t("settings.cancelled"));
                  setOpen(false);
                } catch (err) {
                  toast.error(errorMessage(t, err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {t("settings.cancelConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MembersSection() {
  const { t } = useI18n();
  const { project } = useProject();
  const { session, userById, roleById } = useSession();
  return (
    <div className="space-y-6">
      <Card title={t("settings.members")} description={t("settings.membersHint")}>
        <ul className="divide-y rounded-md border">
          {project.members.map((m) => {
            const u = userById(m.userId);
            return (
              <li key={m.userId} className="flex items-center gap-3 px-4 py-3">
                <UserAvatar user={u} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{u?.name}</div>
                  <div className="text-xs text-muted-foreground">{u?.email}</div>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">{roleById(m.roleId)?.name}</span>
              </li>
            );
          })}
        </ul>
        {session.capabilities.includes("org.manage") && (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("settings.inviteMoved")}{" "}
            <Link href="/members" className="font-medium text-primary underline-offset-4 hover:underline">
              {t("nav.members")}
            </Link>
          </p>
        )}
      </Card>
    </div>
  );
}

/** Organization admins (`org.manage`) only: invitation links and Slack sign-in links. */
export function InviteCard() {
  const { t, formatDateTime } = useI18n();
  const { invitations } = useServices();
  const { session } = useSession();
  const orgId = session.organization.id;
  const id = useId();
  const [jobRole, setJobRole] = useState<JobRole | "none">("none");
  const [link, setLink] = useState<InvitationLink | null>(null);
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SlackSignInLinksResult | null>(null);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("settings.linkCopied"));
    } catch {
      // Clipboard refused (permissions or an insecure context): the URL stays selectable in the field.
    }
  }

  async function createLink() {
    setCreating(true);
    try {
      const created = await invitations.createLink(orgId, jobRole === "none" ? undefined : jobRole);
      setLink(created);
      await copy(created.url);
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setCreating(false);
    }
  }

  async function sendSlackLinks() {
    setSending(true);
    try {
      setResult(await invitations.sendSlackSignInLinks(orgId));
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setSending(false);
    }
  }

  return (
    <Card title={t("settings.inviteTitle", { organization: session.organization.name })} description={t("settings.inviteHint")}>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor={`${id}-role`} className="mb-1.5">
            {t("settings.jobRole")}
          </Label>
          <Select value={jobRole} onValueChange={(v) => setJobRole(v as JobRole | "none")}>
            <SelectTrigger id={`${id}-role`} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("settings.jobRoleNone")}</SelectItem>
              {JOB_ROLES.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button onClick={createLink} disabled={creating}>
          {creating ? <Loader2 className="animate-spin" aria-hidden /> : <Link2 aria-hidden />}
          {creating ? t("settings.creatingLink") : t("settings.copyInviteLink")}
        </Button>
      </div>
      {link && (
        <div className="mt-4">
          <Label htmlFor={`${id}-link`} className="mb-1.5">
            {t("settings.inviteLink")}
          </Label>
          <div className="flex gap-2">
            <Input id={`${id}-link`} value={link.url} readOnly className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="outline" onClick={() => copy(link.url)}>
              <Copy aria-hidden />
              {t("settings.copy")}
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t("settings.linkExpires", { date: formatDateTime(link.expiresAt) })}</p>
        </div>
      )}
      {session.organization.hasSlack && (
        <div className="mt-6 border-t pt-5">
          <h3 className="text-sm font-medium">{t("settings.slackTitle")}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("settings.slackHint")}</p>
          <Button variant="outline" className="mt-3" onClick={sendSlackLinks} disabled={sending}>
            {sending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
            {sending ? t("settings.sendingSlackLinks") : t("settings.sendSlackLinks")}
          </Button>
          {result && (
            <div role="status" className="mt-3 text-sm">
              <p>{result.sent.length === 1 ? t("settings.slackSentOne") : t("settings.slackSent", { n: result.sent.length })}</p>
              {result.skipped.length > 0 && (
                <div className="mt-2">
                  <p className="text-muted-foreground">{t("settings.slackSkipped")}</p>
                  <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                    {result.skipped.map((s) => (
                      <li key={s.slackId}>{t("settings.slackSkippedItem", { slackId: s.slackId, why: s.why })}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

type Ticks = Record<UserId, StageKey[]>;

/** D6 (#24): who approves each step, with role-locked ticks, and each step's policy. */
function ApprovalsSection() {
  const { project, can, readOnly } = useProject();
  // Keyed by the saved approvals, so a save (here or elsewhere) resets the draft; other updates keep it.
  return <ApprovalsEditor key={JSON.stringify([project.stageApprovers, project.stagePolicies])} editable={can("project.manage")} readOnly={readOnly} />;
}

function ApprovalsEditor({ editable, readOnly }: { editable: boolean; readOnly: boolean }) {
  const { t } = useI18n();
  const { project } = useProject();
  const { userById } = useSession();
  const services = useServices();
  const initialTicks = (): Ticks =>
    Object.fromEntries(
      project.members.map((m) => [m.userId, STAGE_KEYS.filter((k) => (project.stageApprovers?.[k] ?? []).includes(m.userId))]),
    );
  // As in Slack (org-brain #492): "All" needs two or more approvers; with fewer, a step's rule is "Any one".
  const policiesFor = (tk: Ticks, chosen: (k: StageKey) => ApprovalPolicy) =>
    Object.fromEntries(
      STAGE_KEYS.map((k) => [k, project.members.filter((m) => tk[m.userId]?.includes(k)).length < 2 ? "any" : chosen(k)]),
    ) as Record<StageKey, ApprovalPolicy>;
  const initialPolicies = () => policiesFor(initialTicks(), (k) => project.stagePolicies?.[k] ?? project.approvalPolicy);
  const [ticks, setTicks] = useState<Ticks>(initialTicks);
  const [policies, setPolicies] = useState(initialPolicies);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // CD-050 (owner, 19 Dec 2026): Org Brain asks an organization admin for a reason to replace the approvers
  // of a step whose card is waiting (400 reason_required); the form then asks for it and sends it again.
  const [reasonStep, setReasonStep] = useState<StageKey | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const done = new Set(project.stages.filter((s) => s.status === "completed").map((s) => s.key));
  const single = (k: StageKey) => project.members.filter((m) => ticks[m.userId]?.includes(k)).length < 2;
  const effective = policiesFor(ticks, (k) => policies[k]);
  const uncovered = STAGE_KEYS.filter((k) => !project.members.some((m) => ticks[m.userId]?.includes(k)));
  const dirty =
    JSON.stringify(ticks) !== JSON.stringify(initialTicks()) || JSON.stringify(effective) !== JSON.stringify(initialPolicies());
  const stepName = (k: StageKey) => `${STAGE_KEYS.indexOf(k) + 1}. ${t(`stages.${k}`)}`;

  function toggle(userId: UserId, k: StageKey, on: boolean) {
    setServerError(null);
    setReasonStep(null);
    setReasonError(null);
    setTicks((prev) => {
      const steps = prev[userId] ?? [];
      return { ...prev, [userId]: STAGE_KEYS.filter((s) => (s === k ? on : steps.includes(s))) };
    });
  }

  async function save(withReason?: string) {
    setSaving(true);
    setServerError(null);
    setReasonError(null);
    try {
      await services.projects.updateApprovals(project.id, {
        approvers: project.members.map((m) => ({ userId: m.userId, approverFor: ticks[m.userId] ?? [] })),
        policies: effective,
        ...(withReason !== undefined && { reason: withReason }),
      });
      setReasonStep(null);
      setReason("");
      toast.success(t("settings.approvalsSaved"));
    } catch (err) {
      const field = isServiceError(err, "validation") ? err.details?.fieldErrors?.reason : undefined;
      if (isServiceError(err) && (hasErrorReason(err, "reason_required") || field)) {
        // The step Org Brain names (a web step key); kept as it was when it names none.
        const step = err.details?.step;
        setReasonStep((was) => ((STAGE_KEYS as readonly string[]).includes(step ?? "") ? (step as StageKey) : (was ?? STAGE_KEYS[0])));
        if (withReason !== undefined) setReasonError(reasonMessage(field, err.message));
      } else if (hasErrorReason(err, "card_waiting")) {
        // 409: not an organization admin. Org Brain's message says which step waits and who can change it.
        setServerError(err.message || errorMessage(t, err));
      } else {
        const stages = err instanceof ServiceError ? (err.details?.stages as StageKey[] | undefined) : undefined;
        setServerError(stages?.length ? t("settings.approvalsNoApprover", { steps: stages.map(stepName).join(", ") }) : errorMessage(t, err));
      }
    } finally {
      setSaving(false);
    }
  }
  function reasonMessage(field: string | undefined, message: string) {
    if (field === "too_long") return t("settings.approvalsReasonTooLong", { max: REASON_MAX });
    if (field === "invalid") return t("settings.approvalsReasonInvalid");
    if (field === "required") return t("settings.approvalsReasonRequired");
    return message;
  }

  const problem = uncovered.length ? t("settings.approvalsNoApprover", { steps: uncovered.map(stepName).join(", ") }) : serverError;

  return (
    <Card title={t("settings.approvals")} description={t("settings.approvalsHint")}>
      <PersonOnlyProvider projectId={project.id} editable={!readOnly}>
      {!editable && !readOnly && (
        <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Lock className="size-4" aria-hidden />
          {t("settings.approvalsReadOnly")}
        </p>
      )}
      <div className="overflow-x-auto rounded-md border" data-testid="approvals-table">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t("settings.approvalsStep")}
              </th>
              {project.members.map((m) => {
                const u = userById(m.userId);
                return (
                  <th key={m.userId} scope="col" className="px-2 py-2 text-center font-medium">
                    <div className="flex flex-col items-center gap-1">
                      <UserAvatar user={u} size="sm" />
                      <span className="whitespace-nowrap">{u?.name.split(" ")[0]}</span>
                      {u?.jobRole && <span className="text-[11px]">{u.jobRole}</span>}
                    </div>
                  </th>
                );
              })}
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t("settings.approvalsPolicy")}
              </th>
              <PersonOnlyHeader />
            </tr>
          </thead>
          <tbody className="divide-y">
            {STAGE_KEYS.map((k) => (
              <tr key={k} data-testid={`approvals-row-${k}`} className={cn(uncovered.includes(k) && "bg-destructive/5")}>
                <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-normal">
                  {stepName(k)}
                  {done.has(k) && <span className="ml-2 text-xs text-muted-foreground">{t("settings.approvalsDone")}</span>}
                </th>
                {project.members.map((m) => {
                  const u = userById(m.userId);
                  const allowed = canApproveStep(u?.jobRole, k);
                  const reason = allowed ? undefined : k === "cls" ? t("create.onlyPm") : t("create.notDev");
                  return (
                    <td key={m.userId} className="px-2 py-2 text-center">
                      <Checkbox
                        checked={ticks[m.userId]?.includes(k) ?? false}
                        disabled={!editable || !allowed || saving}
                        onCheckedChange={(v) => toggle(m.userId, k, v === true)}
                        aria-label={
                          t("settings.approvalsTick", { name: u?.name ?? "", step: t(`stages.${k}`) }) + (reason ? ` (${reason})` : "")
                        }
                        data-testid={`tick-${k}-${m.userId}`}
                      />
                      {/* A locked tick says why, on every screen size (#24 tester note). */}
                      {reason && (
                        <span className="mx-auto mt-0.5 block max-w-16 text-[10px] leading-tight text-muted-foreground" aria-hidden>
                          {reason}
                        </span>
                      )}
                    </td>
                  );
                })}
                <td className="px-3 py-2">
                  <Select
                    value={effective[k]}
                    disabled={!editable || saving || single(k)}
                    onValueChange={(v) => setPolicies((prev) => ({ ...prev, [k]: v as ApprovalPolicy }))}
                  >
                    <SelectTrigger className="h-8 w-28" aria-label={`${t("settings.approvalsPolicy")}: ${stepName(k)}${single(k) ? ` (${t("settings.approvalsPolicySingle")})` : ""}`}
                      title={single(k) ? t("settings.approvalsPolicySingle") : undefined}
                      data-testid={`policy-${k}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("settings.approvalsPolicyAll")}</SelectItem>
                      <SelectItem value="any">{t("settings.approvalsPolicyAny")}</SelectItem>
                    </SelectContent>
                  </Select>
                  {/* A locked menu says why on screen, as the locked ticks do (#88): no hover on a phone. */}
                  {single(k) && (
                    <span className="mt-0.5 block w-28 text-[10px] leading-tight text-muted-foreground" aria-hidden data-testid={`policy-reason-${k}`}>
                      {t("settings.approvalsPolicySingleShort")}
                    </span>
                  )}
                </td>
                <PersonOnlyCell step={k} stepLabel={stepName(k)} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PersonOnlyNote />
      <p className="mt-3 text-xs text-muted-foreground">{t("settings.approvalsApplyHint")}</p>
      {problem && (
        <p role="alert" className="mt-3 text-sm text-destructive" data-testid="approvals-error">
          {problem}
        </p>
      )}
      {editable && reasonStep && dirty && (
        <form
          className="mt-4 space-y-2 rounded-lg border border-warning/40 bg-warning-soft/40 p-4"
          data-testid="approvals-reason"
          onSubmit={(e) => {
            e.preventDefault();
            const text = reason.trim();
            if (!text) return setReasonError(t("settings.approvalsReasonRequired"));
            if (text.length > REASON_MAX) return setReasonError(t("settings.approvalsReasonTooLong", { max: REASON_MAX }));
            void save(text);
          }}
        >
          <h3 className="text-sm font-semibold">{t("settings.approvalsReasonTitle", { step: stepName(reasonStep) })}</h3>
          <p className="text-sm text-muted-foreground">{t("settings.approvalsReasonExplain")}</p>
          <Label htmlFor="approvals-reason-text" className="mt-2">
            {t("settings.approvalsReasonLabel")}
          </Label>
          <Textarea
            id="approvals-reason-text"
            value={reason}
            onChange={(e) => (setReason(e.target.value), setReasonError(null))}
            maxLength={REASON_MAX}
            rows={3}
            aria-invalid={!!reasonError}
            aria-describedby="approvals-reason-count"
            data-testid="approvals-reason-text"
          />
          <p id="approvals-reason-count" className="text-xs text-muted-foreground">
            {t("settings.approvalsReasonCount", { n: reason.trim().length, max: REASON_MAX })}
          </p>
          {reasonError && (
            <p role="alert" className="text-sm text-destructive" data-testid="approvals-reason-error">
              {reasonError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving || !reason.trim()} data-testid="approvals-reason-submit">
              {saving && <Loader2 className="animate-spin" aria-hidden />}
              {t("settings.approvalsReasonSubmit")}
            </Button>
            <Button type="button" variant="ghost" disabled={saving} onClick={() => (setReasonStep(null), setReasonError(null))}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      )}
      {editable && !reasonStep && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => save()} disabled={!dirty || uncovered.length > 0 || saving} data-testid="approvals-save">
            {saving && <Loader2 className="animate-spin" aria-hidden />}
            {saving ? t("settings.approvalsSaving") : t("settings.approvalsSave")}
          </Button>
          <Button
            variant="outline"
            disabled={!dirty || saving}
            onClick={() => {
              setTicks(initialTicks());
              setPolicies(initialPolicies());
              setServerError(null);
            }}
          >
            {t("settings.approvalsReset")}
          </Button>
        </div>
      )}
      </PersonOnlyProvider>
    </Card>
  );
}

/** Org Brain keeps a reason to at most 500 characters (org-brain lib/project-access.mjs REASON_MAX). */
const REASON_MAX = 500;

// ---------------------------------------------------------------------------
// Decided by a person only (owner, 19 Dec 2026; org-brain GLOSSARY.md): one checkbox per step, next to its
// approvers. Nothing is marked by default; each tick is saved at once. Read-only unless Org Brain says this
// person may change the project's approvers (mayChange).
// ---------------------------------------------------------------------------

type PersonOnlyState = {
  read: PersonOnlySteps | undefined;
  error: unknown;
  editable: boolean;
  busy: StageKey | null;
  set: (step: StageKey, stepLabel: string, on: boolean) => void;
};
const PersonOnlyContext = createContext<PersonOnlyState | null>(null);

function PersonOnlyProvider({ projectId, editable, children }: { projectId: string; editable: boolean; children: React.ReactNode }) {
  const { t } = useI18n();
  const services = useServices();
  const { data, error, reload } = useLive(() => services.delegationControls.personOnly(projectId), [projectId]);
  // The PUT's answer shows at once, until the next read replaces it.
  const [saved, setSaved] = useState<{ over: PersonOnlySteps | undefined; value: PersonOnlySteps } | null>(null);
  const [busy, setBusy] = useState<StageKey | null>(null);
  const read = saved && data && saved.over === data ? { ...saved.value, mayChange: data.mayChange } : data;
  async function set(step: StageKey, stepLabel: string, on: boolean) {
    setBusy(step);
    try {
      const value = await services.delegationControls.setPersonOnly(projectId, step, on);
      setSaved({ over: data, value });
      toast.success(on ? t("settings.personOnlyOn", { step: stepLabel }) : t("settings.personOnlyOff", { step: stepLabel }));
    } catch (err) {
      toast.error(isServiceError(err) && err.code !== "unavailable" && /\s/.test(err.message) ? err.message : errorMessage(t, err));
      reload();
    } finally {
      setBusy(null);
    }
  }
  return <PersonOnlyContext.Provider value={{ read, error, editable, busy, set }}>{children}</PersonOnlyContext.Provider>;
}

const usePersonOnly = () => useContext(PersonOnlyContext)!;

function PersonOnlyHeader() {
  const { t } = useI18n();
  return (
    <th scope="col" className="px-3 py-2 text-left font-medium" data-testid="person-only-header">
      <span className="block whitespace-nowrap">{t("settings.personOnly")}</span>
      <span className="block max-w-48 text-[11px] font-normal leading-tight">{t("settings.personOnlyHint")}</span>
    </th>
  );
}

function PersonOnlyCell({ step, stepLabel }: { step: StageKey; stepLabel: string }) {
  const { t } = useI18n();
  const { read, error, editable, busy, set } = usePersonOnly();
  if (!read || !read.known) {
    return (
      <td className="px-3 py-2 text-xs text-muted-foreground" data-testid={`person-only-${step}`}>
        {read || error ? t("status.unknown") : "…"}
      </td>
    );
  }
  const on = read.steps.includes(step);
  return (
    <td className="px-3 py-2">
      <Checkbox
        checked={on}
        disabled={!editable || !read.mayChange || busy !== null}
        onCheckedChange={(v) => set(step, stepLabel, v === true)}
        aria-label={`${t("settings.personOnlyTick", { step: stepLabel })} — ${t("settings.personOnlyHint")}`}
        data-testid={`person-only-${step}`}
      />
    </td>
  );
}

function PersonOnlyNote() {
  const { t } = useI18n();
  const { read, error, editable } = usePersonOnly();
  if (error && !read) return <p className="mt-3 text-xs text-muted-foreground" data-testid="person-only-unknown">{t("settings.personOnlyUnknown")}</p>;
  if (read && !read.known) return <p className="mt-3 text-xs text-muted-foreground" data-testid="person-only-unknown">{t("settings.personOnlyUnknown")}</p>;
  if (read && editable && !read.mayChange)
    return (
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="person-only-read-only">
        <Lock className="size-3.5" aria-hidden />
        {t("settings.personOnlyReadOnly")}
      </p>
    );
  return null;
}

function RepositoriesSection() {
  const { t } = useI18n();
  const { project } = useProject();
  const { application, isoDeliverables } = project.repositories;
  // Projects set up through Org Brain's setup have one repository (#23); older ones have two.
  const repos =
    application.id === isoDeliverables.id
      ? [{ label: t("settings.oneRepo"), repo: application }]
      : [
          { label: t("settings.appRepo"), repo: application },
          { label: t("settings.isoRepo"), repo: isoDeliverables },
        ];
  return (
    <Card title={t("settings.repositories")} description={t("settings.reposHint")}>
      <ul className="space-y-3">
        {repos.map(({ label, repo }) => (
          <li key={repo.id} className="flex items-center gap-3 rounded-md border px-4 py-3">
            <GitBranch className="size-4 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="truncate font-mono text-sm">{repo.fullName}</div>
            </div>
            {repo.private && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                <Lock className="size-3" aria-hidden />
                {t("create.check_private")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
