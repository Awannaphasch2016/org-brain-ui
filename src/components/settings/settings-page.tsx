"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Copy, GitBranch, Link2, Loader2, Lock, Send, Users, Settings2 } from "lucide-react";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProject } from "@/components/project/project-context";
import { useSession } from "@/components/app/session";
import { UserAvatar } from "@/components/common/user-avatar";
import { ErrorState, errorMessage } from "@/components/common/states";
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
import { ServiceError } from "@/services/errors";
import { JOB_ROLES, type InvitationLink, type JobRole, type SlackSignInLinksResult } from "@/domain/types";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "general", Icon: Settings2 },
  { id: "members", Icon: Users },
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
  const cancellable = can("project.cancel") && !["completed", "cancelled", "rejected"].includes(project.status);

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
      </Card>
      {session.capabilities.includes("org.manage") && <InviteCard />}
    </div>
  );
}

/** Organization admins (`org.manage`) only: invitation links and Slack sign-in links. */
function InviteCard() {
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
