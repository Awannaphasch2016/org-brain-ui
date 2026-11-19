"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FolderPlus,
  FolderUp,
  GitBranch,
  Loader2,
  MoreHorizontal,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import type { GitHubConnection, GitHubRepository, ProjectMember, RepositoryValidation, StagedInputNode } from "@/domain/types";
import { useI18n, type TranslationKey } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { useNavigationGuard } from "@/hooks/use-navigation-guard";
import { useSession } from "@/components/app/session";
import { UserAvatar } from "@/components/common/user-avatar";
import { LoadingState, errorMessage } from "@/components/common/states";
import { FileTree, folderOptions } from "@/components/files/file-tree";
import { DeleteDialog, MoveDialog, NameDialog } from "@/components/files/file-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { readUpload } from "@/lib/download";
import { cn } from "@/lib/utils";

const ISO_SUFFIX = "-iso-29110-deliverables";
const STEPS = ["stepDetails", "stepMembers", "stepRepos", "stepInputs", "stepOrganize"] as const;

type TreeNode = StagedInputNode & { id: string; parentId: string | null };
const tmpId = () => `tmp_${Math.random().toString(36).slice(2, 10)}`;

// Sample defaults: a fully random project name, so every new project starts pre-filled.
const ADJECTIVES = ["Amber", "Bright", "Cedar", "Coral", "Harbor", "Jade", "Lotus", "Maple", "Nova", "Silver", "Summit", "Willow"];
const NOUNS = ["Bridge", "Compass", "Garden", "Gallery", "Lantern", "Lighthouse", "Market", "Orchard", "River", "Studio"];
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
function randomProjectName() {
  return `${pick(ADJECTIVES)} ${pick(NOUNS)} Website`;
}
/** GitHub-safe repository name from a project name (falls back for non-Latin names). */
function repoSlug(name: string, fallback: string) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return slug || fallback;
}

interface SampleInput {
  name: string;
  mimeType: string;
}

/** Loads the sample input files bundled with the app for the current language. */
async function loadSampleInputs(locale: string): Promise<StagedInputNode[]> {
  const base = `/sample-inputs/${locale}`;
  const manifest = (await (await fetch(`${base}/manifest.json`)).json()) as SampleInput[];
  return Promise.all(
    manifest.map(async (f) => {
      const text = await (await fetch(`${base}/${encodeURIComponent(f.name)}`)).text();
      return { tempId: tmpId(), parentTempId: null, kind: "file" as const, name: f.name, mimeType: f.mimeType, size: text.length, text };
    }),
  );
}

export function CreateProjectWizard() {
  const { t, locale } = useI18n();
  const services = useServices();
  const router = useRouter();
  const { session, roles } = useSession();
  const [step, setStep] = useState(0);
  const [defaults] = useState(() => ({ name: randomProjectName(), description: t("create.sampleDescription") }));
  const [name, setName] = useState(defaults.name);
  const [description, setDescription] = useState(defaults.description);
  const [preparingRepos, setPreparingRepos] = useState(false);
  const { users } = useSession();
  const [members, setMembers] = useState<ProjectMember[]>(() => {
    const others = users.filter((u) => u.id !== session.user.id).slice(0, 2);
    return [
      { userId: session.user.id, roleId: roles[0]?.id ?? "" },
      ...others.map((u, i) => ({ userId: u.id, roleId: roles[Math.min(i + 1, roles.length - 1)]?.id ?? "" })),
    ];
  });
  const [appRepo, setAppRepo] = useState<GitHubRepository | null>(null);
  const [isoRepo, setIsoRepo] = useState<GitHubRepository | null>(null);
  const [appValidation, setAppValidation] = useState<RepositoryValidation | null>(null);
  const [isoValidation, setIsoValidation] = useState<RepositoryValidation | null>(null);
  const [inputs, setInputs] = useState<StagedInputNode[]>([]);
  const [organized, setOrganized] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);
  const [done, setDone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const [sampleCount, setSampleCount] = useState(0);
  const dirty = !done && (name !== defaults.name || description !== defaults.description || inputs.length !== sampleCount);

  // Pre-attach the sample input files.
  useEffect(() => {
    let cancelled = false;
    loadSampleInputs(locale)
      .then((files) => {
        if (cancelled) return;
        setInputs((current) => (current.length ? current : files));
        setSampleCount(files.length);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [locale]);

  /** Selects (creating if needed) the default repositories derived from the project name. */
  const prepareDefaultRepos = async () => {
    if (appRepo && isoRepo && appRepo.name === repoSlug(name, appRepo.name)) return;
    setPreparingRepos(true);
    try {
      const connection = await services.github.getConnection();
      if (!connection.connected) await services.github.connect();
      const appName = repoSlug(name, `project-${Date.now().toString(36)}`);
      const isoName = `${appName}${ISO_SUFFIX}`;
      const existing = await services.github.listRepositories();
      const ensure = async (repoName: string) => existing.find((r) => r.name === repoName) ?? (await services.github.createRepository(repoName));
      const app = await ensure(appName);
      const iso = await ensure(isoName);
      setAppRepo(app);
      setIsoRepo(iso);
      setAppValidation(await services.github.validateRepository(app.id, "application"));
      setIsoValidation(await services.github.validateRepository(iso.id, "iso_deliverables", app.name));
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setPreparingRepos(false);
    }
  };
  const releaseGuard = useNavigationGuard(dirty, t("create.leave"));

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const validate = (s: number) => {
    const e: Record<string, string> = {};
    if (s === 0 && !name.trim()) e.name = t("create.errorName");
    if (s === 1 && members.length === 0) e.members = t("create.errorMembers");
    if (s === 2 && !(appValidation?.ok && isoValidation?.ok)) e.repos = t("create.errorRepos");
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = async () => {
    if (!validate(step)) return;
    if (step === 3 && !organized) {
      setStep(4);
      setOrganizing(true);
      try {
        const proposal = await services.inputs.proposeOrganization(inputs);
        setInputs(proposal);
        setOrganized(true);
      } catch (e) {
        toast.error(errorMessage(t, e));
        setStep(3);
      } finally {
        setOrganizing(false);
      }
      return;
    }
    if (step === 1) await prepareDefaultRepos();
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const create = async () => {
    if (!appRepo || !isoRepo) return;
    setCreating(true);
    try {
      const project = await services.projects.create({
        name: name.trim(),
        description: description.trim() || undefined,
        members,
        repositories: { application: appRepo, isoDeliverables: isoRepo },
        inputs,
      });
      await releaseGuard();
      setDone(true);
      router.push(`/projects/${project.id}/stages/intake`);
    } catch (e) {
      toast.error(errorMessage(t, e));
      setCreating(false);
    }
  };

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-surface outline-none">
      <div className="mx-auto max-w-4xl px-8 py-8">
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/">
            <ArrowLeft aria-hidden />
            {t("nav.home")}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">{t("create.title")}</h1>
        <p className="mt-2 inline-flex items-center gap-2 rounded-md bg-info-soft px-3 py-1.5 text-sm text-accent-foreground">
          <Sparkles className="size-4" aria-hidden />
          {t("create.defaultsHint")}
        </p>
        <ol aria-label={t("create.steps")} className="mt-6 flex items-center gap-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2" aria-current={i === step ? "step" : undefined}>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                  i < step && "border-primary bg-primary text-primary-foreground",
                  i === step && "border-primary text-primary ring-2 ring-primary/20",
                  i > step && "text-muted-foreground",
                )}
              >
                {i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn("text-sm", i === step ? "font-medium" : "text-muted-foreground")}>{t(`create.${s}`)}</span>
              {i < STEPS.length - 1 && <span className="h-px flex-1 bg-border" aria-hidden />}
            </li>
          ))}
        </ol>

        <section className="mt-6 rounded-xl border bg-background p-6 shadow-xs" aria-labelledby="step-heading">
          <h2 id="step-heading" ref={headingRef} tabIndex={-1} className="mb-5 text-lg font-semibold outline-none">
            {t(`create.${STEPS[step]}`)}
          </h2>
          {step === 0 && (
            <DetailsStep name={name} setName={setName} description={description} setDescription={setDescription} error={errors.name} />
          )}
          {step === 1 && <MembersStep members={members} setMembers={setMembers} error={errors.members} />}
          {step === 2 && (
            <ReposStep
              appRepo={appRepo}
              isoRepo={isoRepo}
              setAppRepo={setAppRepo}
              setIsoRepo={setIsoRepo}
              appValidation={appValidation}
              isoValidation={isoValidation}
              setAppValidation={setAppValidation}
              setIsoValidation={setIsoValidation}
              error={errors.repos}
            />
          )}
          {step === 3 && <InputsStep inputs={inputs} setInputs={setInputs} />}
          {step === 4 && (organizing ? <LoadingState label={t("create.organizing")} /> : <OrganizeStep inputs={inputs} setInputs={setInputs} />)}

          <div className="mt-8 flex items-center justify-between border-t pt-5">
            <Button variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || creating}>
              <ArrowLeft aria-hidden />
              {t("common.back")}
            </Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={next} disabled={preparingRepos}>
                {t("create.next")}
                <ArrowRight aria-hidden />
              </Button>
            ) : (
              <Button onClick={create} disabled={creating || organizing}>
                {creating ? <Loader2 className="animate-spin" aria-hidden /> : <CheckCircle2 aria-hidden />}
                {creating ? t("create.creating") : t("create.approveBegin")}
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
    <p id={id} role="alert" className="mt-1 text-sm text-destructive">
      {children}
    </p>
  );
}

function DetailsStep({
  name,
  setName,
  description,
  setDescription,
  error,
}: {
  name: string;
  setName: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  error?: string;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="space-y-5">
      <div>
        <Label htmlFor={`${id}-name`} className="mb-1.5">
          {t("create.name")} <span aria-hidden className="text-destructive">*</span>
        </Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("create.namePlaceholder")}
          required
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${id}-name-err` : undefined}
        />
        <FieldError id={`${id}-name-err`}>{error}</FieldError>
      </div>
      <div>
        <Label htmlFor={`${id}-desc`} className="mb-1.5">
          {t("create.description")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
        </Label>
        <Textarea id={`${id}-desc`} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("create.descriptionPlaceholder")} />
      </div>
    </div>
  );
}

function MembersStep({
  members,
  setMembers,
  error,
}: {
  members: ProjectMember[];
  setMembers: (m: ProjectMember[]) => void;
  error?: string;
}) {
  const { t } = useI18n();
  const { users, roles, userById } = useSession();
  const available = users.filter((u) => !members.some((m) => m.userId === u.id));
  const [adding, setAdding] = useState<string>("");
  const id = useId();
  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">{t("create.membersHint")}</p>
      <ul className="divide-y rounded-md border" aria-describedby={error ? `${id}-err` : undefined}>
        {members.map((m) => {
          const u = userById(m.userId);
          return (
            <li key={m.userId} className="flex items-center gap-3 px-4 py-2.5">
              <UserAvatar user={u} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{u?.name}</div>
                <div className="text-xs text-muted-foreground">{u?.email}</div>
              </div>
              <Select value={m.roleId} onValueChange={(v) => setMembers(members.map((x) => (x.userId === m.userId ? { ...x, roleId: v } : x)))}>
                <SelectTrigger className="w-44" aria-label={`${t("settings.role")}: ${u?.name}`}>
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
              <Button variant="ghost" size="icon-sm" onClick={() => setMembers(members.filter((x) => x.userId !== m.userId))} aria-label={t("create.removeMember", { name: u?.name ?? "" })}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      <FieldError id={`${id}-err`}>{error}</FieldError>
      {available.length > 0 && (
        <div className="mt-4 flex items-center gap-2">
          <Select value={adding} onValueChange={setAdding}>
            <SelectTrigger className="w-72" aria-label={t("create.addMember")}>
              <SelectValue placeholder={t("create.addMember")} />
            </SelectTrigger>
            <SelectContent>
              {available.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name} · {u.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            disabled={!adding}
            onClick={() => {
              setMembers([...members, { userId: adding, roleId: roles[Math.min(2, roles.length - 1)].id }]);
              setAdding("");
            }}
          >
            <Plus aria-hidden />
            {t("create.addMember")}
          </Button>
        </div>
      )}
    </div>
  );
}

function ReposStep(props: {
  appRepo: GitHubRepository | null;
  isoRepo: GitHubRepository | null;
  setAppRepo: (r: GitHubRepository | null) => void;
  setIsoRepo: (r: GitHubRepository | null) => void;
  appValidation: RepositoryValidation | null;
  isoValidation: RepositoryValidation | null;
  setAppValidation: (v: RepositoryValidation | null) => void;
  setIsoValidation: (v: RepositoryValidation | null) => void;
  error?: string;
}) {
  const { t } = useI18n();
  const services = useServices();
  const [authOpen, setAuthOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const { data: connection, reload: reloadConnection } = useLive<GitHubConnection>(() => services.github.getConnection(), []);
  const { data: repos, reload: reloadRepos } = useLive<GitHubRepository[]>(
    () => (connection?.connected ? services.github.listRepositories() : Promise.resolve([])),
    [connection?.connected],
  );

  const connect = async () => {
    setConnecting(true);
    try {
      await services.github.connect();
      setAuthOpen(false);
      reloadConnection();
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setConnecting(false);
    }
  };

  const chooseApp = async (repo: GitHubRepository) => {
    props.setAppRepo(repo);
    props.setAppValidation(null);
    props.setIsoRepo(null);
    props.setIsoValidation(null);
    props.setAppValidation(await services.github.validateRepository(repo.id, "application"));
  };
  const chooseIso = async (repo: GitHubRepository) => {
    props.setIsoRepo(repo);
    props.setIsoValidation(null);
    props.setIsoValidation(await services.github.validateRepository(repo.id, "iso_deliverables", props.appRepo?.name));
  };

  const isoName = props.appRepo ? `${props.appRepo.name}${ISO_SUFFIX}` : "";

  return (
    <div className="space-y-6">
      <div className="rounded-lg border p-4">
        <div className="flex items-center gap-3">
          <GitBranch className="size-5" aria-hidden />
          <div className="flex-1">
            <h3 className="text-sm font-semibold">{t("create.githubTitle")}</h3>
            <p className="text-xs text-muted-foreground">{t("create.githubHint")}</p>
          </div>
          {connection?.connected ? (
            <span className="inline-flex items-center gap-1.5 text-sm text-success">
              <CheckCircle2 className="size-4" aria-hidden />
              {t("create.connectedAs", { login: connection.accountLogin ?? "" })}
            </span>
          ) : (
            <Button onClick={() => setAuthOpen(true)}>
              <GitBranch aria-hidden />
              {t("create.connect")}
            </Button>
          )}
        </div>
      </div>
      {connection?.connected && repos && (
        <>
          <RepoPicker
            title={t("create.appRepo")}
            hint={t("create.appRepoHint")}
            repos={repos.filter((r) => !r.name.endsWith(ISO_SUFFIX))}
            selected={props.appRepo}
            validation={props.appValidation}
            onSelect={chooseApp}
            onCreated={(r) => {
              reloadRepos();
              chooseApp(r);
            }}
          />
          <RepoPicker
            title={t("create.isoRepo")}
            hint={props.appRepo ? t("create.isoRepoHint", { name: isoName }) : t("create.appRepoHint")}
            repos={repos.filter((r) => r.name.endsWith(ISO_SUFFIX))}
            selected={props.isoRepo}
            validation={props.isoValidation}
            onSelect={chooseIso}
            onCreated={(r) => {
              reloadRepos();
              chooseIso(r);
            }}
            fixedName={isoName}
            disabled={!props.appValidation?.ok}
          />
          <p className="rounded-md bg-info-soft px-3 py-2 text-xs text-accent-foreground">{t("create.noPublishNote")}</p>
        </>
      )}
      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}
      <Dialog open={authOpen} onOpenChange={setAuthOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("create.authorizeTitle")}</DialogTitle>
            <DialogDescription>{t("create.authorizeBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAuthOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={connect} disabled={connecting}>
              {connecting && <Loader2 className="animate-spin" aria-hidden />}
              {connecting ? t("create.connecting") : t("create.authorize")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RepoPicker({
  title,
  hint,
  repos,
  selected,
  validation,
  onSelect,
  onCreated,
  fixedName,
  disabled,
}: {
  title: string;
  hint: string;
  repos: GitHubRepository[];
  selected: GitHubRepository | null;
  validation: RepositoryValidation | null;
  onSelect: (r: GitHubRepository) => void;
  onCreated: (r: GitHubRepository) => void;
  fixedName?: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const services = useServices();
  const id = useId();
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (name: string) => {
    setBusy(true);
    setError(null);
    try {
      onCreated(await services.github.createRepository(name));
      setNewName("");
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };
  const fixedExists = fixedName ? repos.some((r) => r.name === fixedName) : false;

  return (
    <fieldset disabled={disabled} className="rounded-lg border p-4 disabled:opacity-50">
      <legend className="sr-only">{title}</legend>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mb-3 text-xs text-muted-foreground">{hint}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={selected?.id ?? ""} onValueChange={(v) => onSelect(repos.find((r) => r.id === v)!)}>
          <SelectTrigger id={id} className="w-80" aria-label={`${title}: ${t("create.selectRepo")}`}>
            <SelectValue placeholder={t("create.selectRepo")} />
          </SelectTrigger>
          <SelectContent>
            {repos.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {fixedName ? (
          !fixedExists && (
            <Button variant="outline" onClick={() => create(fixedName)} disabled={busy || !fixedName}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
              {t("create.createRepoAs", { name: fixedName })}
            </Button>
          )
        ) : (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newName.trim()) create(newName.trim());
            }}
          >
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="new-repository" aria-label={t("create.createRepo")} className="w-48 font-mono" />
            <Button type="submit" variant="outline" disabled={busy || !newName.trim()}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
              {t("common.create")}
            </Button>
          </form>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {selected && (
        <ul className="mt-3 space-y-1" aria-live="polite">
          {validation === null ? (
            <li className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              {t("common.loading")}
            </li>
          ) : (
            validation.checks.map((c) => (
              <li key={c.id} className={cn("flex items-center gap-2 text-xs", c.passed ? "text-success" : "text-destructive")}>
                {c.passed ? <CheckCircle2 className="size-3.5" aria-hidden /> : <XCircle className="size-3.5" aria-hidden />}
                {t(`create.check_${c.id}` as TranslationKey)}
              </li>
            ))
          )}
        </ul>
      )}
    </fieldset>
  );
}

function InputsStep({ inputs, setInputs }: { inputs: StagedInputNode[]; setInputs: (v: StagedInputNode[]) => void }) {
  const { t } = useI18n();
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const add = async (files: FileList | File[]) => {
    const next = [...inputs];
    const folderMap = new Map<string, string>();
    for (const f of Array.from(files)) {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath;
      let parent: string | null = null;
      if (rel) {
        const parts = rel.split("/").slice(0, -1);
        let path = "";
        for (const p of parts) {
          path = `${path}/${p}`;
          if (!folderMap.has(path)) {
            const existing = next.find((n) => n.kind === "folder" && n.parentTempId === parent && n.name === p);
            const id = existing?.tempId ?? tmpId();
            if (!existing) next.push({ tempId: id, parentTempId: parent, kind: "folder", name: p });
            folderMap.set(path, id);
          }
          parent = folderMap.get(path)!;
        }
      }
      const u = await readUpload(f);
      next.push({ tempId: tmpId(), parentTempId: parent, kind: "file", name: u.name, mimeType: u.mimeType, size: u.size, text: u.text });
    }
    setInputs(next);
  };

  const remove = (tempId: string) => {
    const drop = new Set([tempId]);
    let changed = true;
    while (changed) {
      changed = false;
      inputs.forEach((n) => {
        if (n.parentTempId && drop.has(n.parentTempId) && !drop.has(n.tempId)) {
          drop.add(n.tempId);
          changed = true;
        }
      });
    }
    setInputs(inputs.filter((n) => !drop.has(n.tempId)));
  };

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">{t("create.inputsHint")}</p>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
        className={cn("rounded-lg border-2 border-dashed p-8 text-center text-sm text-muted-foreground", over && "border-primary bg-accent")}
      >
        <Upload className="mx-auto mb-2 size-6" aria-hidden />
        {t("inputs.dropHint")}{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => filesRef.current?.click()}>
          {t("inputs.chooseFiles")}
        </button>{" "}
        /{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={() => folderRef.current?.click()}>
          {t("inputs.chooseFolder")}
        </button>
        <input ref={filesRef} type="file" multiple className="sr-only" tabIndex={-1} onChange={(e) => e.target.files && add(e.target.files).then(() => (e.target.value = ""))} />
        <input
          ref={folderRef}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          {...({ webkitdirectory: "" } as Record<string, string>)}
          onChange={(e) => e.target.files && add(e.target.files).then(() => (e.target.value = ""))}
        />
      </div>
      {inputs.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">{t("create.noInputs")}</p>
      ) : (
        <div className="mt-4 rounded-md border p-2">
          <FileTree
            nodes={inputs.map((n) => ({ ...n, id: n.tempId, parentId: n.parentTempId }))}
            label={t("create.stepInputs")}
            actions={(n) => (
              <Button variant="ghost" size="icon-xs" onClick={() => remove(n.id)} aria-label={`${t("common.delete")} ${n.name}`}>
                <Trash2 aria-hidden />
              </Button>
            )}
          />
        </div>
      )}
    </div>
  );
}

type OrganizeDialog =
  | { type: "newFolder"; parentId: string | null }
  | { type: "rename"; node: TreeNode }
  | { type: "move"; node: TreeNode }
  | { type: "delete"; node: TreeNode }
  | null;

/** Staged (unsaved) correction of the AI-proposed folder tree. */
function OrganizeStep({ inputs, setInputs }: { inputs: StagedInputNode[]; setInputs: (v: StagedInputNode[]) => void }) {
  const { t } = useI18n();
  const [dialog, setDialog] = useState<OrganizeDialog>(null);
  const nodes = useMemo<TreeNode[]>(() => inputs.map((n) => ({ ...n, id: n.tempId, parentId: n.parentTempId })), [inputs]);

  const siblingsHave = (parentId: string | null, name: string, exclude?: string) =>
    inputs.some((n) => n.parentTempId === parentId && n.name === name && n.tempId !== exclude);
  const assertUnique = (parentId: string | null, name: string, exclude?: string) => {
    if (siblingsHave(parentId, name, exclude)) throw new Error(t("errors.conflict"));
  };
  const isDescendant = (nodeId: string, target: string | null) => {
    for (let cur = target; cur; cur = inputs.find((n) => n.tempId === cur)?.parentTempId ?? null) if (cur === nodeId) return true;
    return false;
  };
  const move = (id: string, folder: string | null) => {
    const node = inputs.find((n) => n.tempId === id);
    if (!node || isDescendant(id, folder)) return;
    assertUnique(folder, node.name, id);
    setInputs(inputs.map((n) => (n.tempId === id ? { ...n, parentTempId: folder } : n)));
  };
  const remove = (id: string) => {
    const drop = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      inputs.forEach((n) => n.parentTempId && drop.has(n.parentTempId) && !drop.has(n.tempId) && (drop.add(n.tempId), (changed = true)));
    }
    setInputs(inputs.filter((n) => !drop.has(n.tempId)));
  };

  return (
    <div>
      <p className="mb-3 flex items-start gap-2 rounded-md bg-info-soft px-3 py-2 text-sm text-accent-foreground">
        <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t("create.organizeHint")}
      </p>
      <div className="mb-2 flex items-center justify-between">
        <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">{t("create.staged")}</span>
        <Button size="sm" variant="outline" onClick={() => setDialog({ type: "newFolder", parentId: null })}>
          <FolderPlus aria-hidden />
          {t("create.createFolderAt")}
        </Button>
      </div>
      <div className="rounded-md border p-2">
        {nodes.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t("create.noInputs")}</p>
        ) : (
          <FileTree
            nodes={nodes}
            label={t("create.stepOrganize")}
            onMove={(id, folder) => {
              try {
                move(id, folder);
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
            actions={(n) => (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-xs" aria-label={t("inputs.actions", { name: n.name })}>
                    <MoreHorizontal aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {n.kind === "folder" && (
                    <>
                      <DropdownMenuItem onSelect={() => setDialog({ type: "newFolder", parentId: n.id })}>
                        <FolderUp aria-hidden />
                        {t("inputs.newFolder")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem onSelect={() => setDialog({ type: "rename", node: n })}>{t("common.rename")}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setDialog({ type: "move", node: n })}>{t("common.move")}</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => setDialog({ type: "delete", node: n })}>
                    {t("common.delete")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          />
        )}
      </div>
      <NameDialog
        open={dialog?.type === "newFolder"}
        title={t("inputs.newFolder")}
        label={t("inputs.folderName")}
        submitLabel={t("common.create")}
        onOpenChange={(o) => !o && setDialog(null)}
        onSubmit={(name) => {
          const parent = dialog?.type === "newFolder" ? dialog.parentId : null;
          assertUnique(parent, name);
          setInputs([...inputs, { tempId: tmpId(), parentTempId: parent, kind: "folder", name }]);
        }}
      />
      <NameDialog
        open={dialog?.type === "rename"}
        title={t("common.rename")}
        label={t("inputs.newName")}
        initial={dialog?.type === "rename" ? dialog.node.name : ""}
        submitLabel={t("common.save")}
        onOpenChange={(o) => !o && setDialog(null)}
        onSubmit={(name) => {
          const node = (dialog as { node: TreeNode }).node;
          assertUnique(node.parentId, name, node.id);
          setInputs(inputs.map((n) => (n.tempId === node.id ? { ...n, name } : n)));
        }}
      />
      <MoveDialog
        open={dialog?.type === "move"}
        name={dialog?.type === "move" ? dialog.node.name : ""}
        current={dialog?.type === "move" ? dialog.node.parentId : null}
        options={dialog?.type === "move" ? folderOptions(nodes, dialog.node.id) : []}
        onOpenChange={(o) => !o && setDialog(null)}
        onSubmit={(folder) => move((dialog as { node: TreeNode }).node.id, folder)}
      />
      <DeleteDialog
        open={dialog?.type === "delete"}
        name={dialog?.type === "delete" ? dialog.node.name : ""}
        isFolder={dialog?.type === "delete" && dialog.node.kind === "folder"}
        onOpenChange={(o) => !o && setDialog(null)}
        onConfirm={() => {
          remove((dialog as { node: TreeNode }).node.id);
          setDialog(null);
        }}
      />
    </div>
  );
}
