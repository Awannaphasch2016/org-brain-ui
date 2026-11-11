"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, CircleAlert, GitBranch, KeyRound, Loader2, Lock, Plus, Trash2, Users, Settings2 } from "lucide-react";
import type { CredentialEntry, CredentialRequirement } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useProject } from "@/components/project/project-context";
import { useSession } from "@/components/app/session";
import { UserAvatar } from "@/components/common/user-avatar";
import { EmptyState, ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { ServiceError, isServiceError } from "@/services/errors";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "general", Icon: Settings2 },
  { id: "members", Icon: Users },
  { id: "repositories", Icon: GitBranch },
  { id: "credentials", Icon: KeyRound },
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
      <header className="flex shrink-0 items-center gap-3 border-b bg-background px-5 py-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/projects/${project.id}/stages/${project.currentStage}`}>
            <ArrowLeft aria-hidden />
            {t("viewer.backToWorkspace")}
          </Link>
        </Button>
        <div className="h-6 w-px bg-border" aria-hidden />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{t("settings.title")}</h1>
          <p className="truncate text-xs text-muted-foreground">{project.name}</p>
        </div>
        <StatusBadge status={project.status} />
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label={t("settings.title")} className="w-56 shrink-0 border-r bg-surface p-3">
          <ul className="space-y-0.5">
            {SECTIONS.map(({ id, Icon }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={section === id ? "page" : undefined}
                  onClick={() => router.replace(`${pathname}?section=${id}`, { scroll: false })}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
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
          <div className="mx-auto max-w-3xl px-8 py-8">
            {readOnly && (
              <p className="mb-6 flex items-center gap-2 rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground" role="status">
                <Lock className="size-4" aria-hidden />
                {t("settings.readOnlyProject")}
              </p>
            )}
            {section === "general" && <GeneralSection />}
            {section === "members" && <MembersSection />}
            {section === "repositories" && <RepositoriesSection />}
            {section === "credentials" && <CredentialsSection />}
          </div>
        </main>
      </div>
    </>
  );
}

function Card({ title, description, children, tone }: { title: string; description?: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <section className={cn("rounded-xl border bg-background p-6", tone === "danger" && "border-destructive/30")}>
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
  const cancellable = can("project.cancel") && !["completed", "cancelled"].includes(project.status);

  return (
    <div className="space-y-6">
      <Card title={t("settings.general")}>
        <dl className="grid grid-cols-[180px_1fr] gap-y-3 text-sm">
          <dt className="text-muted-foreground">{t("settings.projectName")}</dt>
          <dd className="font-medium">{project.name}</dd>
          <dt className="text-muted-foreground">{t("settings.description")}</dt>
          <dd>{project.description || "—"}</dd>
          <dt className="text-muted-foreground">{t("settings.approvalPolicy")}</dt>
          <dd>
            {project.approvalPolicy === "all" ? t("settings.policyAll") : t("settings.policyAny")}
            <span className="block text-xs text-muted-foreground">{t("settings.policyHint")}</span>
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
  const { userById, roleById } = useSession();
  return (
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
    </Card>
  );
}

function RepositoriesSection() {
  const { t } = useI18n();
  const { project } = useProject();
  const repos = [
    { label: t("settings.appRepo"), repo: project.repositories.application },
    { label: t("settings.isoRepo"), repo: project.repositories.isoDeliverables },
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

function CredentialsSection() {
  const { t, relativeTime } = useI18n();
  const services = useServices();
  const { project, can } = useProject();
  const canManage = can("credentials.manage");
  const { data, loading, reload } = useProjectLive<{ entries: CredentialEntry[]; reqs: CredentialRequirement[] }>(
    project.id,
    async () => {
      const [entries, reqs] = await Promise.all([services.credentials.list(project.id), services.credentials.listRequirements(project.id)]);
      return { entries, reqs };
    },
    [],
    ["credentials.updated", "project.updated"],
  );
  const [adding, setAdding] = useState<string | null | false>(false);
  const [replacing, setReplacing] = useState<CredentialEntry | null>(null);
  const [deleting, setDeleting] = useState<CredentialEntry | null>(null);

  // Target configuration status is asynchronous; refresh while pending.
  const pending = data?.entries.some((e) => e.targets.some((x) => x.status === "pending"));
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(reload, 1200);
    return () => clearInterval(timer);
  }, [pending, reload]);

  if (loading || !data) return <LoadingState />;

  return (
    <div className="space-y-6">
      <Card title={t("settings.credentials")} description={t("settings.credentialsHint")}>
        {data.reqs.length > 0 && (
          <div className="mb-5">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("settings.requiredByFactory")}</h3>
            <ul className="space-y-1.5">
              {data.reqs.map((r) => (
                <li key={r.name} className="flex items-center gap-3 text-sm">
                  {r.satisfied ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <CircleAlert className="size-4 text-warning" aria-hidden />}
                  <span className="font-mono">{r.name}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{r.purpose}</span>
                  {r.satisfied ? (
                    <span className="text-xs text-success">{t("settings.satisfied")}</span>
                  ) : canManage ? (
                    <Button size="xs" variant="outline" onClick={() => setAdding(r.name)}>
                      <Plus aria-hidden />
                      {t("settings.addCredential")}
                    </Button>
                  ) : (
                    <span className="text-xs text-warning">{t("settings.missing")}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.entries.length === 0 ? (
          <EmptyState icon={KeyRound} title={t("settings.noCredentials")} className="rounded-md border border-dashed" />
        ) : (
          <table className="w-full text-sm">
            <caption className="sr-only">{t("settings.credentials")}</caption>
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 font-medium">{t("settings.credentialName")}</th>
                <th scope="col" className="py-2 font-medium">{t("settings.credentialValue")}</th>
                <th scope="col" className="py-2 font-medium">GitHub / AWS</th>
                <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.entries.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="py-3 pr-3">
                    <div className="font-mono text-[13px]">{e.name}</div>
                    {e.description && <div className="text-xs text-muted-foreground">{e.description}</div>}
                    <div className="text-xs text-muted-foreground">{relativeTime(e.updatedAt)}</div>
                  </td>
                  <td className="py-3 pr-3">
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <Lock className="size-3" aria-hidden />
                      <span aria-hidden>••••••••</span>
                      <span>{t("settings.valueSet")}</span>
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <ul className="space-y-0.5">
                      {e.targets.map((x) => (
                        <li key={x.system} className="flex items-center gap-1.5 text-xs">
                          {x.status === "configured" ? (
                            <CheckCircle2 className="size-3.5 text-success" aria-hidden />
                          ) : x.status === "pending" ? (
                            <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden />
                          ) : (
                            <CircleAlert className="size-3.5 text-warning" aria-hidden />
                          )}
                          {t(`settings.${x.system}`)}:{" "}
                          {x.status === "configured" ? t("settings.configured") : x.status === "pending" ? t("settings.pendingConfig") : t("settings.notConfigured")}
                          {x.status !== "not_configured" && <span className="text-muted-foreground">({t("common.simulated").toLowerCase()})</span>}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="py-3 text-right">
                    {canManage && (
                      <div className="flex justify-end gap-1">
                        <Button size="xs" variant="outline" onClick={() => setReplacing(e)}>
                          {t("settings.replaceValue")}
                        </Button>
                        <Button size="icon-xs" variant="ghost" onClick={() => setDeleting(e)} aria-label={`${t("settings.deleteCredential")}: ${e.name}`}>
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {canManage && (
          <Button className="mt-4" onClick={() => setAdding("")}>
            <Plus aria-hidden />
            {t("settings.addCredential")}
          </Button>
        )}
      </Card>
      <CredentialDialog open={adding !== false} presetName={adding || ""} onOpenChange={(o) => !o && setAdding(false)} />
      <CredentialDialog open={Boolean(replacing)} replace={replacing} onOpenChange={(o) => !o && setReplacing(null)} />
      <AlertDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("settings.deleteCredential")}</AlertDialogTitle>
            <AlertDialogDescription>{t("settings.deleteCredentialConfirm", { name: deleting?.name ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (!deleting) return;
                try {
                  await services.credentials.remove(project.id, deleting.id);
                } catch (e) {
                  toast.error(errorMessage(t, e));
                }
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Add a credential, or replace the value of an existing one. Values are write-only. */
type CredentialDialogProps = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  presetName?: string;
  replace?: CredentialEntry | null;
};

function CredentialDialog(props: CredentialDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        {/* Unmounted while closed: the write-only value never lingers in state. */}
        <CredentialForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function CredentialForm({ onOpenChange, presetName = "", replace }: CredentialDialogProps) {
  const { t } = useI18n();
  const services = useServices();
  const { project } = useProject();
  const id = useId();
  const [name, setName] = useState(presetName);
  const [description, setDescription] = useState("");
  const [value, setValue] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!replace && !/^[A-Z][A-Z0-9_]{1,63}$/.test(name.trim())) errs.name = t("settings.errorFormat");
    if (!value) errs.value = t("settings.errorValue");
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      if (replace) await services.credentials.replaceValue(project.id, replace.id, value);
      else await services.credentials.create(project.id, { name: name.trim(), description, value });
      setValue("");
      onOpenChange(false);
    } catch (err) {
      if (isServiceError(err, "conflict")) setErrors({ name: t("settings.errorDuplicate") });
      else if (isServiceError(err, "validation") && err.details?.fieldErrors?.name) setErrors({ name: t("settings.errorFormat") });
      else toast.error(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  };

  return (
        <form onSubmit={submit} noValidate autoComplete="off">
          <DialogHeader>
            <DialogTitle>{replace ? `${t("settings.replaceValue")}: ${replace.name}` : t("settings.addCredential")}</DialogTitle>
            <DialogDescription>{t("settings.credentialValueHint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 space-y-4">
            {!replace && (
              <>
                <div>
                  <Label htmlFor={`${id}-name`} className="mb-1.5">
                    {t("settings.credentialName")}
                  </Label>
                  <Input
                    id={`${id}-name`}
                    value={name}
                    onChange={(e) => setName(e.target.value.toUpperCase())}
                    className="font-mono"
                    aria-invalid={Boolean(errors.name) || undefined}
                    aria-describedby={`${id}-name-hint`}
                  />
                  <p id={`${id}-name-hint`} className={cn("mt-1 text-xs", errors.name ? "text-destructive" : "text-muted-foreground")} role={errors.name ? "alert" : undefined}>
                    {errors.name ?? t("settings.credentialNameHint")}
                  </p>
                </div>
                <div>
                  <Label htmlFor={`${id}-desc`} className="mb-1.5">
                    {t("settings.credentialDescription")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
                  </Label>
                  <Textarea id={`${id}-desc`} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
                </div>
              </>
            )}
            <div>
              <Label htmlFor={`${id}-value`} className="mb-1.5">
                {t("settings.credentialValue")}
              </Label>
              <Input
                id={`${id}-value`}
                type="password"
                autoComplete="new-password"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-invalid={Boolean(errors.value) || undefined}
                aria-describedby={errors.value ? `${id}-value-err` : undefined}
              />
              {errors.value && (
                <p id={`${id}-value-err`} role="alert" className="mt-1 text-xs text-destructive">
                  {errors.value}
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {t("common.save")}
            </Button>
          </DialogFooter>
        </form>
  );
}
