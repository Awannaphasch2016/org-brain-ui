"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Workflow,
  X,
  XCircle,
} from "lucide-react";
import {
  STAGE_KEYS,
  type ProjectSummary,
  type SetupConnections,
  type SetupTeamMember,
  type SetupTor,
  type StageKey,
} from "@/domain/types";
import {
  TOR_EXTENSIONS,
  TOR_MAX_BYTES,
  canApproveStep,
  freeName,
  torTitle,
} from "@/domain/setup";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { hasErrorReason } from "@/services/errors";
import { useLive } from "@/hooks/use-live";
import { useNavigationGuard } from "@/hooks/use-navigation-guard";
import { useSession } from "@/components/app/session";
import { UserAvatar } from "@/components/common/user-avatar";
import {
  EmptyState,
  LoadingState,
  errorMessage,
} from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Org Brain's setup, as in Slack (SU-00…SU-13): connections, workflow, TOR, team and approvals, then name and create. */
const STEPS = [
  "stepConnections",
  "stepWorkflow",
  "stepTor",
  "stepTeam",
  "stepCreate",
] as const;
const MAX_NAME = 80;

type TorRefusal = "file_type" | "file_size" | "file_count" | "file_encoding";

/** Size for people: bytes below 1 KB, else whole KB. */
function formatBytes(n: number) {
  return n < 1024 ? `${n} B` : `${Math.round(n / 1024)} KB`;
}

/** Reads a file as UTF-8 text; null when it isn't valid UTF-8 (TR-SU-10, #77). */
async function readUtf8(file: File): Promise<string | null> {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    return null;
  }
}

export function CreateProjectWizard() {
  const { session } = useSession();
  // D7 (TR-X-01): someone whose role lacks project.create gets the reason, not the wizard.
  if (!session.capabilities.includes("project.create"))
    return <CreateNotAllowed />;
  return <CreateProjectWizardForm />;
}

function CreateNotAllowed() {
  const { t } = useI18n();
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex flex-1 items-center justify-center bg-surface outline-none"
    >
      <EmptyState
        icon={Lock}
        title={t("home.createDeniedTitle")}
        hint={t("home.createNotAllowed")}
        className="max-w-md"
        action={
          <Button asChild variant="outline" data-testid="create-denied-back">
            <Link href="/">{t("home.backHome")}</Link>
          </Button>
        }
      />
    </main>
  );
}

/** The steps a member may approve, given their job role. */
function allowedSteps(
  jobRole: Parameters<typeof canApproveStep>[0],
): StageKey[] {
  return STAGE_KEYS.filter((k) => canApproveStep(jobRole, k));
}

const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `key_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;

function CreateProjectWizardForm() {
  const { t } = useI18n();
  const services = useServices();
  const router = useRouter();
  const { session, roles, userById } = useSession();
  const [step, setStep] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // SU-01/02: connections.
  const [connections, setConnections] = useState<SetupConnections | null>(null);
  const [checking, setChecking] = useState(true);
  // SU-03: workflow.
  const [workflow, setWorkflow] = useState<"iso" | null>(null);
  // SU-04/05/06: TOR.
  const [tor, setTor] = useState<SetupTor | null>(null);
  // SU-07/08: team and approvals. The starter approves every step their job role allows.
  const [team, setTeam] = useState<SetupTeamMember[]>(() => [
    {
      userId: session.user.id,
      roleId: roles[0]?.id ?? "",
      approverFor: allowedSteps(userById(session.user.id)?.jobRole),
    },
  ]);
  const [teamError, setTeamError] = useState<string>();
  // SU-09…SU-13: name and create. One key for the whole setup, so Try again never makes a second project.
  const [idempotencyKey] = useState(newKey);
  const [name, setName] = useState<string | null>(null);
  const [nameNotice, setNameNotice] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // While the name is being changed, Create waits for Save or Cancel.
  const [renaming, setRenaming] = useState(false);
  const [done, setDone] = useState(false);
  const { data: projects } = useLive<ProjectSummary[]>(
    () => services.projects.list(),
    [],
  );
  const takenNames = useMemo(
    () => (projects ?? []).map((p) => p.name),
    [projects],
  );

  const dirty = !done && (workflow !== null || tor !== null || team.length > 1);
  const releaseGuard = useNavigationGuard(dirty, t("create.leave"));

  const check = async () => {
    setChecking(true);
    try {
      setConnections(await services.setup.checkConnections());
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    let live = true;
    services.setup
      .checkConnections()
      .then((c) => live && setConnections(c))
      .catch((e) => toast.error(errorMessage(t, e)))
      .finally(() => live && setChecking(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  // TR-SU-17: the name is suggested from the TOR's title; a taken name gets a number.
  const suggested = useMemo(
    () =>
      tor
        ? freeName(torTitle(tor.text) || t("create.untitled"), takenNames)
        : "",
    [tor, takenNames, t],
  );
  const projectName = name ?? suggested;

  const connected = connections !== null && connections.blocked.length === 0;
  const canNext =
    step === 0
      ? connected && !checking
      : step === 1
        ? workflow !== null
        : step === 2
          ? tor !== null
          : true;

  const next = () => {
    if (step === 3) {
      // TR-SU-17: Done needs someone who may approve the first step (TOR).
      if (!team.some((m) => m.approverFor.includes("tor"))) {
        setTeamError(t("create.errorNoTorApprover"));
        return;
      }
      setTeamError(undefined);
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const cancel = async () => {
    // TR-SU-25/28: Cancel setup on every step; nothing is made.
    await releaseGuard();
    setDone(true);
    toast.message(t("create.cancelled"));
    router.push("/");
  };

  const create = async () => {
    if (!tor || !workflow) return;
    setCreating(true);
    setFailed(null);
    setNameNotice(undefined);
    try {
      const project = await services.projects.create({
        name: projectName.trim(),
        workflow,
        tor,
        team,
        idempotencyKey,
      });
      await releaseGuard();
      setDone(true);
      toast.success(t("create.created", { name: project.name }));
      router.push(`/projects/${project.id}/stages/tor`);
    } catch (e) {
      setCreating(false);
      if (hasErrorReason(e, "name_taken")) {
        // TR-SU-26: taken meanwhile; nothing was made. Offer the server's free name.
        const free =
          e.details?.suggestedName ??
          freeName(projectName, [...takenNames, projectName]);
        setNameNotice(
          t("create.nameTakenMeanwhile", { name: projectName, free }),
        );
        setName(free);
        return;
      }
      if (hasErrorReason(e, "no_first_step_approver")) {
        setTeamError(t("create.errorNoTorApprover"));
        setStep(3);
        return;
      }
      if (hasErrorReason(e, "steps_uncovered")) {
        // Org Brain lists the steps nobody may approve yet.
        const stages = ((e.details?.stages as string[] | undefined) ?? []).filter(
          (k): k is StageKey => (STAGE_KEYS as readonly string[]).includes(k),
        );
        setTeamError(
          t("create.errorStepsUncovered", {
            steps: stages.map((k) => t(`stages.${k}`)).join(", "),
          }),
        );
        setStep(3);
        return;
      }
      if (hasErrorReason(e, "connections_missing")) {
        // A connection broke after the check: back to the connections step, checked afresh.
        setStep(0);
        void check();
        return;
      }
      // SU-12: creation failed; Try again repeats the same key.
      setFailed(errorMessage(t, e));
    }
  };

  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex-1 overflow-y-auto bg-surface outline-none"
    >
      <div className="mx-auto max-w-4xl px-4 py-6 md:px-8 md:py-8">
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/">
            <ArrowLeft aria-hidden />
            {t("nav.home")}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("create.title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("create.subtitle")}
        </p>
        <ol
          aria-label={t("create.steps")}
          className="mt-6 flex items-center gap-2"
          data-testid="setup-steps"
        >
          {STEPS.map((s, i) => (
            <li
              key={s}
              className="flex flex-1 items-center gap-2"
              aria-current={i === step ? "step" : undefined}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                  i < step &&
                    "border-primary bg-primary text-primary-foreground",
                  i === step &&
                    "border-primary text-primary ring-2 ring-primary/20",
                  i > step && "text-muted-foreground",
                )}
              >
                {i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              <span
                className={cn(
                  "hidden text-sm sm:inline",
                  i === step ? "font-medium" : "text-muted-foreground",
                )}
              >
                {t(`create.${s}`)}
              </span>
              {i < STEPS.length - 1 && (
                <span className="h-px flex-1 bg-border" aria-hidden />
              )}
            </li>
          ))}
        </ol>

        <section
          className="mt-6 rounded-xl border bg-background p-4 shadow-xs md:p-6"
          aria-labelledby="step-heading"
          data-testid={`setup-${STEPS[step]}`}
        >
          <h2
            id="step-heading"
            ref={headingRef}
            tabIndex={-1}
            className="mb-5 text-lg font-semibold outline-none"
          >
            {t(`create.${STEPS[step]}`)}
          </h2>
          {step === 0 && (
            <ConnectionsStep
              connections={connections}
              checking={checking}
              onCheck={check}
            />
          )}
          {step === 1 && (
            <WorkflowStep workflow={workflow} setWorkflow={setWorkflow} />
          )}
          {step === 2 && <TorStep tor={tor} setTor={setTor} />}
          {step === 3 && (
            <TeamStep team={team} setTeam={setTeam} error={teamError} />
          )}
          {step === 4 && (
            <CreateStep
              name={projectName}
              setName={(v) => {
                setName(v);
                setNameNotice(undefined);
              }}
              takenNames={takenNames}
              tor={tor}
              team={team}
              creating={creating}
              failed={failed}
              notice={nameNotice}
              renaming={renaming}
              setRenaming={setRenaming}
            />
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t pt-5">
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                disabled={step === 0 || creating}
              >
                <ArrowLeft aria-hidden />
                {t("common.back")}
              </Button>
              <Button
                variant="ghost"
                onClick={cancel}
                disabled={creating}
                data-testid="setup-cancel"
              >
                <X aria-hidden />
                {t("create.cancel")}
              </Button>
            </div>
            {step < STEPS.length - 1 ? (
              <Button
                onClick={next}
                disabled={!canNext}
                data-testid="setup-next"
              >
                {step === 3 ? t("create.teamDone") : t("create.next")}
                <ArrowRight aria-hidden />
              </Button>
            ) : (
              <Button
                onClick={create}
                disabled={
                  creating ||
                  renaming ||
                  !projectName.trim() ||
                  projectName.length > MAX_NAME
                }
                data-testid="setup-create"
              >
                {creating ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : failed ? (
                  <RefreshCw aria-hidden />
                ) : (
                  <CheckCircle2 aria-hidden />
                )}
                {creating
                  ? t("create.creating")
                  : failed
                    ? t("create.tryAgain")
                    : t("create.create")}
              </Button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-2 text-sm text-destructive">
      {children}
    </p>
  );
}

function ConnectionsStep({
  connections,
  checking,
  onCheck,
}: {
  connections: SetupConnections | null;
  checking: boolean;
  onCheck: () => void;
}) {
  const { t } = useI18n();
  if (!connections)
    return <LoadingState label={t("create.checkingConnections")} />;
  const blocked = connections.blocked.length > 0;
  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">
        {t("create.connectionsHint")}
      </p>
      <ul className="divide-y rounded-md border">
        {connections.connections.map((c) => {
          const required = !c.ok && connections.blocked.includes(c.label);
          return (
            <li
              key={c.label}
              className="flex items-start gap-3 px-4 py-3"
              data-testid={`conn-${c.label.toLowerCase()}`}
              data-state={c.ok ? "connected" : "missing"}
            >
              {checking ? (
                <Loader2
                  className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground"
                  aria-hidden
                />
              ) : c.ok ? (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
              ) : (
                <XCircle
                  className={cn("mt-0.5 size-5 shrink-0", required ? "text-destructive" : "text-warning")}
                  aria-hidden
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{c.label}</div>
                <div className="text-xs text-muted-foreground">{c.detail}</div>
                {!c.ok && c.advice && <div className="mt-1 text-xs">{c.advice}</div>}
              </div>
              <span
                className={cn(
                  "shrink-0 text-sm",
                  c.ok ? "text-muted-foreground" : required ? "font-medium text-destructive" : "text-warning",
                )}
              >
                {c.ok ? t("create.connected") : required ? t("create.missing") : t("create.missingOptional")}
              </span>
            </li>
          );
        })}
      </ul>
      {blocked && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning-soft px-4 py-3 text-sm"
          data-testid="conn-blocked"
        >
          <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden />
          <span className="min-w-0 flex-1">
            {t("create.connectionsBlocked")}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={onCheck}
            disabled={checking}
            data-testid="conn-check-again"
          >
            <RefreshCw className={cn(checking && "animate-spin")} aria-hidden />
            {t("create.checkAgain")}
          </Button>
        </div>
      )}
    </div>
  );
}

function WorkflowStep({
  workflow,
  setWorkflow,
}: {
  workflow: "iso" | null;
  setWorkflow: (w: "iso") => void;
}) {
  const { t } = useI18n();
  const chosen = workflow === "iso";
  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">
        {t("create.workflowHint")}
      </p>
      <button
        type="button"
        role="radio"
        aria-checked={chosen}
        onClick={() => setWorkflow("iso")}
        data-testid="workflow-iso"
        className={cn(
          "flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          chosen && "border-primary ring-2 ring-primary/20",
        )}
      >
        <Workflow className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {t("create.workflowIso")}
          </span>
          <span className="block text-xs text-muted-foreground">
            {t("create.workflowIsoHint")}
          </span>
        </span>
        <span
          className={cn(
            "flex size-5 items-center justify-center rounded-full border",
            chosen && "border-primary bg-primary text-primary-foreground",
          )}
          aria-hidden
        >
          {chosen && <Check className="size-3" />}
        </span>
      </button>
      {chosen && (
        <p className="mt-3 text-sm" data-testid="workflow-chosen">
          {t("create.workflowChosen")}
        </p>
      )}
    </div>
  );
}

function TorStep({
  tor,
  setTor,
}: {
  tor: SetupTor | null;
  setTor: (t: SetupTor | null) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [refusal, setRefusal] = useState<TorRefusal | null>(null);

  const pickFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setRefusal(null);
    // TR-SU-10: one .md or .txt file of at most 1 MB.
    if (list.length > 1) return setRefusal("file_count");
    const file = list[0];
    if (!TOR_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext)))
      return setRefusal("file_type");
    if (file.size > TOR_MAX_BYTES) return setRefusal("file_size");
    const text = await readUtf8(file);
    if (text === null) return setRefusal("file_encoding");
    if (!text.trim()) return setRefusal("file_type");
    setTor({ text, fileName: file.name });
  };

  // SU-05: TOR received.
  if (tor) {
    const title = torTitle(tor.text);
    const preview = tor.text
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .slice(0, 6)
      .join("\n");
    return (
      <div data-testid="tor-received">
        <div className="flex items-start gap-3 rounded-md border p-4">
          <FileText
            className="mt-0.5 size-5 shrink-0 text-primary"
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">
              {title || t("create.untitled")}
            </div>
            <div className="text-xs text-muted-foreground">
              {tor.fileName
                ? t("create.torFromFile", { name: tor.fileName })
                : t("create.torPasted")}{" "}
              ·{" "}
              {formatBytes(new Blob([tor.text]).size)}
            </div>
            <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-3 font-sans text-xs text-muted-foreground">
              {preview}
            </pre>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {t("create.torReceivedHint")}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => {
            setTor(null);
            setDraft("");
          }}
          data-testid="tor-clear"
        >
          <Trash2 aria-hidden />
          {t("create.torClear")}
        </Button>
      </div>
    );
  }

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">
        {t("create.torHint")}
      </p>
      <Label htmlFor={`${id}-text`} className="mb-1.5">
        {t("create.torPaste")}
      </Label>
      <Textarea
        id={`${id}-text`}
        rows={8}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={t("create.torPlaceholder")}
        data-testid="tor-text"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          onClick={() => {
            if (new Blob([draft]).size > TOR_MAX_BYTES)
              return setRefusal("file_size");
            setRefusal(null);
            setTor({ text: draft });
          }}
          disabled={!draft.trim()}
          data-testid="tor-use-text"
        >
          <Check aria-hidden />
          {t("create.torUseText")}
        </Button>
        <span className="text-sm text-muted-foreground">{t("create.or")}</span>
        <input
          ref={fileRef}
          type="file"
          accept={TOR_EXTENSIONS.join(",")}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-testid="tor-file"
          onChange={(e) => {
            void pickFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          <Upload aria-hidden />
          {t("create.torUpload")}
        </Button>
      </div>
      {refusal && (
        // SU-06: TOR refused, with the reason.
        <p
          role="alert"
          className="mt-3 flex items-center gap-2 text-sm text-destructive"
          data-testid="tor-refused"
          data-reason={refusal}
        >
          <XCircle className="size-4 shrink-0" aria-hidden />
          {t(`create.torRefused_${refusal}`)}
        </p>
      )}
    </div>
  );
}

function TeamStep({
  team,
  setTeam,
  error,
}: {
  team: SetupTeamMember[];
  setTeam: (m: SetupTeamMember[]) => void;
  error?: string;
}) {
  const { t } = useI18n();
  const { users: sessionUsers, roles, session } = useSession();
  const { membership } = useServices();
  // Asked again here: with real data, the organization's people come with the setup opened at the connections step.
  const { data: freshUsers } = useLive(() => membership.listOrganizationUsers(), []);
  const users = freshUsers ?? sessionUsers;
  const userById = (userId: string) => users.find((u) => u.id === userId);
  const available = users.filter((u) => !team.some((m) => m.userId === u.id));
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const id = useId();
  const update = (userId: string, patch: Partial<SetupTeamMember>) =>
    setTeam(team.map((m) => (m.userId === userId ? { ...m, ...patch } : m)));
  const editingMember = team.find((m) => m.userId === editing);

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">
        {t("create.teamHint")}
      </p>
      <ul
        className="divide-y rounded-md border"
        aria-describedby={error ? `${id}-err` : undefined}
      >
        {team.map((m) => {
          const u = userById(m.userId);
          const starter = m.userId === session.user.id;
          return (
            <li
              key={m.userId}
              className="flex flex-wrap items-center gap-3 px-4 py-2.5"
              data-testid={`team-${m.userId}`}
            >
              <UserAvatar user={u} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">
                  {u?.name}
                  {starter && (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {t("create.starter")}
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {u?.jobRole ? `${u.jobRole} · ` : ""}
                  {t("create.approvesCount", {
                    n: m.approverFor.length,
                    total: STAGE_KEYS.length,
                  })}
                </div>
              </div>
              <Select
                value={m.roleId}
                onValueChange={(v) => update(m.userId, { roleId: v })}
              >
                <SelectTrigger
                  className="w-40"
                  aria-label={`${t("settings.role")}: ${u?.name}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditing(m.userId)}
                data-testid={`approvals-${m.userId}`}
              >
                <Pencil aria-hidden />
                {t("create.approvals")}
              </Button>
              {/* TR-SU-16: the starter can't be removed. */}
              {!starter && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() =>
                    setTeam(team.filter((x) => x.userId !== m.userId))
                  }
                  aria-label={t("create.removeMember", { name: u?.name ?? "" })}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <FieldError id={`${id}-err`}>{error}</FieldError>
      {available.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Select value={adding} onValueChange={setAdding}>
            <SelectTrigger
              className="w-72 max-w-full"
              aria-label={t("create.addMember")}
              data-testid="team-add-select"
            >
              <SelectValue placeholder={t("create.addMember")} />
            </SelectTrigger>
            <SelectContent>
              {available.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}
                  {u.jobRole ? ` · ${u.jobRole}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            disabled={!adding}
            data-testid="team-add"
            onClick={() => {
              setTeam([
                ...team,
                {
                  userId: adding,
                  roleId: roles[Math.min(1, roles.length - 1)].id,
                  approverFor: [],
                },
              ]);
              setAdding("");
            }}
          >
            <Plus aria-hidden />
            {t("create.addMember")}
          </Button>
        </div>
      )}
      {editingMember && (
        <ApprovalsDialog
          key={editingMember.userId}
          member={editingMember}
          onClose={() => setEditing(null)}
          onSave={(steps) => {
            update(editingMember.userId, { approverFor: steps });
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

/** SU-08: one member's approvals. Ticks the job role doesn't allow are shown, disabled, with the reason. */
function ApprovalsDialog({
  member,
  onClose,
  onSave,
}: {
  member: SetupTeamMember;
  onClose: () => void;
  onSave: (steps: StageKey[]) => void;
}) {
  const { t } = useI18n();
  const { userById } = useSession();
  const [steps, setSteps] = useState<StageKey[]>(member.approverFor);
  const u = userById(member.userId);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="approvals-dialog">
        <DialogHeader>
          <DialogTitle>
            {t("create.approvalsTitle", { name: u?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("create.approvalsHint")}</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-1 sm:grid-cols-2">
          {STAGE_KEYS.map((k, i) => {
            const allowed = canApproveStep(u?.jobRole, k);
            const checked = steps.includes(k);
            return (
              <li key={k}>
                <label
                  className={cn(
                    "flex items-start gap-2 rounded px-2 py-1.5 text-sm",
                    allowed
                      ? "cursor-pointer hover:bg-accent/40"
                      : "opacity-60",
                  )}
                >
                  <Checkbox
                    checked={checked}
                    disabled={!allowed}
                    onCheckedChange={(v) =>
                      setSteps(
                        v
                          ? STAGE_KEYS.filter(
                              (s) => s === k || steps.includes(s),
                            )
                          : steps.filter((s) => s !== k),
                      )
                    }
                    data-testid={`tick-${k}`}
                    className="mt-0.5"
                  />
                  <span>
                    {i + 1}. {t(`stages.${k}`)}
                    {!allowed && (
                      <span className="block text-xs text-muted-foreground">
                        {t(k === "cls" ? "create.onlyPm" : "create.notDev")}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={() => onSave(steps)} data-testid="approvals-save">
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateStep(props: {
  name: string;
  setName: (v: string) => void;
  takenNames: string[];
  tor: SetupTor | null;
  team: SetupTeamMember[];
  creating: boolean;
  failed: string | null;
  notice?: string;
  renaming: boolean;
  setRenaming: (v: boolean) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const { renaming, setRenaming } = props;
  const [draft, setDraft] = useState(props.name);
  const draftError = !draft.trim()
    ? t("create.errorName")
    : draft.trim().length > MAX_NAME
      ? t("create.errorNameLong", { n: MAX_NAME })
      : props.takenNames.some(
            (n) => n.trim().toLowerCase() === draft.trim().toLowerCase(),
          )
        ? t("create.errorNameTaken")
        : undefined;
  const approvers = props.team.filter((m) => m.approverFor.length > 0).length;

  if (props.creating)
    // SU-11: creating.
    return <LoadingState label={t("create.creatingHint")} />;

  return (
    <div className="space-y-5">
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">
            {t("create.summaryWorkflow")}
          </dt>
          <dd className="font-medium">{t("create.workflowIso")}</dd>
        </div>
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">
            {t("create.summaryTor")}
          </dt>
          <dd className="truncate font-medium">
            {props.tor?.fileName ?? t("create.torPasted")}
          </dd>
        </div>
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">
            {t("create.summaryTeam")}
          </dt>
          <dd className="font-medium">
            {t("create.summaryTeamValue", { n: props.team.length, approvers })}
          </dd>
        </div>
      </dl>

      <div>
        <div className="text-xs text-muted-foreground">{t("create.name")}</div>
        {!renaming ? (
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <span className="text-lg font-semibold" data-testid="setup-name">
              {props.name}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setDraft(props.name);
                setRenaming(true);
              }}
              data-testid="setup-rename"
            >
              <Pencil aria-hidden />
              {t("create.changeName")}
            </Button>
          </div>
        ) : (
          // SU-10: changing the name.
          <div className="mt-1">
            <Label htmlFor={`${id}-name`} className="sr-only">
              {t("create.name")}
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id={`${id}-name`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="max-w-md"
                aria-invalid={!!draftError}
                aria-describedby={draftError ? `${id}-name-err` : undefined}
                data-testid="setup-name-input"
              />
              <Button
                size="sm"
                disabled={!!draftError}
                onClick={() => {
                  props.setName(draft.trim());
                  setRenaming(false);
                }}
                data-testid="setup-name-save"
              >
                {t("common.save")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setRenaming(false)}
              >
                {t("common.cancel")}
              </Button>
            </div>
            <FieldError id={`${id}-name-err`}>{draftError}</FieldError>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          {t("create.nameHint")}
        </p>
      </div>

      {props.notice && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-4 py-3 text-sm"
          data-testid="setup-name-taken"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden
          />
          {props.notice}
        </p>
      )}
      {props.failed && (
        // SU-12: creation failed. Try again uses the same key, so it never makes a second project.
        <p
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
          data-testid="setup-failed"
        >
          <XCircle
            className="mt-0.5 size-4 shrink-0 text-destructive"
            aria-hidden
          />
          <span>
            {t("create.failed")}{" "}
            <span className="text-muted-foreground">{props.failed}</span>
          </span>
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("create.createHint")}</p>
    </div>
  );
}
