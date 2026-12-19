"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import { JOB_ROLES, type JobRole, type OrganizationMember } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { isServiceError } from "@/services/errors";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { Card, InviteCard } from "@/components/settings/settings-page";
import { StopSwitchCard } from "@/components/delegates/stop-switch";
import type { DelegationPause } from "@/domain/types";
import { Button } from "@/components/ui/button";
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

/**
 * Members (Zoe's W1, 18 Dec): the organization's people, for its admins. Change a job role,
 * make or remove an organization admin, remove a person, and invite someone new. The last
 * admin can't be removed or demoted; Org Brain enforces it too ("last_admin").
 */
export function MembersPage() {
  const { t } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const admin = session.capabilities.includes("org.manage");
  const orgId = session.organization.id;
  const { data, error, loading, reload } = useLive(() => (admin ? services.orgMembers.list(orgId) : Promise.resolve(null)), [admin, orgId]);
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<OrganizationMember | null>(null);

  const notAdmin = !admin || isServiceError(error, "permission");
  const notServed = isServiceError(error, "not_found");
  const members = [...(data ?? [])].sort((a, b) => Number(b.admin) - Number(a.admin) || a.name.localeCompare(b.name));
  const adminCount = members.filter((m) => m.admin).length;

  async function run(m: OrganizationMember, action: () => Promise<unknown>, done: string) {
    setBusy(m.userId);
    try {
      await action();
      toast.success(done);
      await reload();
    } catch (err) {
      toast.error(isServiceError(err, "conflict") ? t("members.lastAdmin") : errorMessage(t, err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-background outline-none">
      <div className="mx-auto max-w-5xl space-y-6 px-6 py-8 lg:px-8">
        <div>
          <h1 className="font-sans text-2xl font-semibold">{t("members.title", { organization: session.organization.name })}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("members.subtitle")}</p>
        </div>

        {notAdmin ? (
          <EmptyState title={t("members.adminsOnly")} className="rounded-xl border bg-surface" />
        ) : loading ? (
          <LoadingState />
        ) : notServed ? (
          <EmptyState title={t("members.notAvailable")} hint={t("members.notAvailableHint")} className="rounded-xl border bg-surface" />
        ) : error && !data ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <Card title={t("members.people", { n: members.length })}>
            <ul className="divide-y rounded-md border" data-testid="org-members">
              {members.map((m) => {
                const lastAdmin = m.admin && adminCount <= 1;
                const me = m.userId === session.user.id;
                return (
                  <li key={m.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {m.name}
                        {me && <span className="text-xs font-normal text-muted-foreground">{t("members.you")}</span>}
                        {m.admin && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                            <ShieldCheck className="size-3" aria-hidden />
                            {t("members.admin")}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {m.email ? `${m.email} · ` : ""}
                        {m.webConnected ? t("members.webConnected") : t("members.webNotConnected")}
                      </div>
                    </div>
                    <Select
                      value={m.jobRole ?? "none"}
                      disabled={busy === m.userId}
                      onValueChange={(v) =>
                        run(m, () => services.orgMembers.update(orgId, m.userId, { jobRole: v === "none" ? null : (v as JobRole) }), t("members.roleChanged", { name: m.name }))
                      }
                    >
                      <SelectTrigger className="w-36" aria-label={t("members.jobRoleOf", { name: m.name })}>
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
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-32"
                      disabled={busy === m.userId || lastAdmin}
                      title={lastAdmin ? t("members.lastAdmin") : undefined}
                      onClick={() =>
                        run(
                          m,
                          () => services.orgMembers.update(orgId, m.userId, { admin: !m.admin }),
                          m.admin ? t("members.adminRemoved", { name: m.name }) : t("members.adminMade", { name: m.name }),
                        )
                      }
                    >
                      {busy === m.userId && <Loader2 className="animate-spin" aria-hidden />}
                      {m.admin ? t("members.removeAdmin") : t("members.makeAdmin")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      disabled={busy === m.userId || lastAdmin || me}
                      title={lastAdmin ? t("members.lastAdmin") : me ? t("members.notYourself") : undefined}
                      onClick={() => setRemoving(m)}
                    >
                      {t("members.remove")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        {admin && <InviteCard />}
        {/* The organization's stop switch for delegate agents (owner, 19 Dec 2026), with its other settings. */}
        {admin && <OrgStopSwitch orgId={orgId} />}
      </div>

      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("members.removeTitle", { name: removing?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("members.removeHint", { organization: session.organization.name })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                const m = removing;
                setRemoving(null);
                if (m) void run(m, () => services.orgMembers.remove(orgId, m.userId), t("members.removed", { name: m.name }));
              }}
            >
              {t("members.remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function OrgStopSwitch({ orgId }: { orgId: string }) {
  const services = useServices();
  const { data, reload } = useLive(() => services.delegationControls.pause(orgId), [orgId]);
  const [switched, setSwitched] = useState<{ over: DelegationPause | undefined; value: DelegationPause } | null>(null);
  const pause = switched && switched.over === data ? switched.value : data;
  return <StopSwitchCard pause={pause} onChanged={(next) => (setSwitched({ over: data, value: next }), reload())} />;
}
