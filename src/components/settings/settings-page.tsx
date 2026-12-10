"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, GitBranch, Loader2, Lock, Users, Settings2 } from "lucide-react";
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
