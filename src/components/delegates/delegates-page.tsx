"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Bot, Check, ClipboardCheck, KeyRound, Loader2, Plus, TriangleAlert, X } from "lucide-react";
import {
  DELEGATE_ACTIONS,
  NEW_PROJECT_ACTIONS,
  STAGE_KEYS,
  type DelegableOption,
  type DelegateAction,
  type DelegateAgent,
  type DelegateDecision,
  type DelegateGrant,
  type DelegationPause,
  type StageKey,
} from "@/domain/types";
import { allEligible, delegableChoices, keepEligible, narrowDefault } from "@/domain/delegation";
import { useI18n, type TFunction } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { isServiceError } from "@/services/errors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";
import { everyWhileVisible } from "@/lib/visible-interval";
import { PausedBanner, StopSwitchCard } from "@/components/delegates/stop-switch";

/** How often the page reads the agents again, so a delegate agent's new decisions appear (#129). */
const REFRESH_MS = 30_000;

/** Org Brain's refusal, shown as returned (#129); the generic wording only when it sent none. */
function refusalOf(t: TFunction, error: unknown) {
  if (!isServiceError(error) || error.code === "unavailable") return errorMessage(t, error);
  // Org Brain's delegate routes answer `{ error: { code, message, reason? } }`: show `message` (#129).
  // Only when it sent none does the message hold the bare HTTP status text; then a sentence reason, if any.
  const bare = !error.message || /^(Bad Request|Unauthorized|Forbidden|Not Found|Conflict|Unprocessable Content|Unprocessable Entity)$/i.test(error.message);
  const reason = error.details?.reason;
  if (bare && reason && /\s/.test(reason)) return reason;
  return bare ? errorMessage(t, error) : error.message;
}

/**
 * Delegate agents (#129): a person registers AI agents, gives each some of their own
 * gate decisions through grants, sees what each decided, and takes grants back or
 * disables the agent. Every member manages their own; an admin also sees every
 * member's (Org Brain filters the list), and may disable them or take grants back.
 * Org Brain enforces every rule; the page shows its refusals as returned.
 */
export function DelegatesPage() {
  const { t } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const { data: rawAgents, error, loading, reload } = useLive(
    () => services.delegates.list(),
    [],
    (onChange) => everyWhileVisible(onChange, REFRESH_MS),
  );
  // Org Brain may name a project by id only; the person's project list gives its name.
  const { data: projects } = useLive(() => services.projects.list().catch(() => []), []);
  const [key, setKey] = useState<{ agentName: string; key: string } | null>(null);
  // The stop switch (owner, 19 Dec 2026): read with the agents, so the banner follows a pause made elsewhere.
  const orgId = session.organization.id;
  const { data: readPause, reload: reloadPause } = useLive(
    () => services.delegationControls.pause(orgId),
    [orgId],
    (onChange) => everyWhileVisible(onChange, REFRESH_MS),
  );
  // The switch's own answer shows at once; the next read replaces it.
  const [switched, setSwitched] = useState<{ over: DelegationPause | undefined; value: DelegationPause } | null>(null);
  const pause = switched && switched.over === readPause ? switched.value : readPause;

  const agents = withProjectNames(rawAgents, projects);
  const mine = agents?.filter((a) => !a.owner || a.owner.id === session.user.id) ?? [];
  const others = agents?.filter((a) => a.owner && a.owner.id !== session.user.id) ?? [];
  const byOwner = new Map<string, DelegateAgent[]>();
  for (const a of others) byOwner.set(a.owner!.name, [...(byOwner.get(a.owner!.name) ?? []), a]);

  return (
    <main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto bg-surface outline-none">
      <div className="mx-auto max-w-3xl space-y-6 px-3 py-4 md:px-8 md:py-8">
        <header>
          <h1 className="text-xl font-semibold">{t("delegates.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("delegates.intro")}</p>
        </header>

        <PausedBanner pause={pause} />
        <StopSwitchCard pause={pause} onChanged={(next) => (setSwitched({ over: readPause, value: next }), reloadPause())} />

        <RegisterCard onRegistered={(agentName, k) => (setKey({ agentName, key: k }), reload())} />

        {loading ? (
          <LoadingState />
        ) : error && !agents ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <>
            <section aria-labelledby="mine" className="space-y-3">
              <h2 id="mine" className="text-base font-semibold">
                {t("delegates.mine")}
              </h2>
              {mine.length === 0 ? (
                <div className="rounded-xl border bg-background">
                  <EmptyState icon={Bot} title={t("delegates.noneTitle")} hint={t("delegates.noneHint")} />
                </div>
              ) : (
                mine.map((a) => <AgentCard key={a.id} agent={a} own onChanged={reload} onKey={(k) => setKey({ agentName: a.name, key: k })} />)
              )}
            </section>
            {others.length > 0 && (
              <section aria-labelledby="others" className="space-y-3" data-testid="delegates-others">
                <div>
                  <h2 id="others" className="text-base font-semibold">
                    {t("delegates.others")}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t("delegates.othersHint")}</p>
                </div>
                {[...byOwner].map(([owner, list]) => (
                  <div key={owner} className="space-y-3">
                    <h3 className="text-sm font-medium text-muted-foreground">{t("delegates.ownedBy", { name: owner })}</h3>
                    {list.map((a) => (
                      <AgentCard key={a.id} agent={a} own={false} onChanged={reload} onKey={() => {}} />
                    ))}
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
      {key && <KeyPanel agentName={key.agentName} secret={key.key} onClosed={() => setKey(null)} />}
    </main>
  );
}

function withProjectNames(agents: DelegateAgent[] | undefined, projects: { id: string; name: string }[] | undefined) {
  if (!agents || !projects?.length) return agents;
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const named = <T extends { project: { id: string; name: string } | null }>(x: T): T =>
    x.project && x.project.name === x.project.id && names.has(x.project.id) ? { ...x, project: { id: x.project.id, name: names.get(x.project.id)! } } : x;
  return agents.map((a) => ({ ...a, grants: a.grants.map(named), decisions: a.decisions.map(named) }));
}

function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-background p-4 md:p-6", className)} {...rest}>
      {children}
    </section>
  );
}

function RegisterCard({ onRegistered }: { onRegistered: (name: string, key: string) => void }) {
  const { t } = useI18n();
  const services = useServices();
  const id = useId();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  return (
    <Card aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("delegates.registerTitle")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("delegates.registerHint")}</p>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setRefusal(null);
          try {
            const made = await services.delegates.register(name.trim());
            setName("");
            onRegistered(made.agent.name || name.trim(), made.key);
          } catch (err) {
            setRefusal(refusalOf(t, err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="flex-1">
          <Label htmlFor={`${id}-name`} className="mb-1.5">
            {t("delegates.name")}
          </Label>
          <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("delegates.namePlaceholder")} autoComplete="off" maxLength={80} data-testid="delegate-name" />
        </div>
        <Button type="submit" disabled={!name.trim() || busy} data-testid="delegate-register">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          {t("delegates.register")}
        </Button>
      </form>
      {refusal && <Refusal text={refusal} />}
    </Card>
  );
}

function Refusal({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-danger-soft px-3 py-2 text-sm text-destructive">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </p>
  );
}

/**
 * The key, shown exactly once (#129). It lives only in this panel's state: never stored,
 * logged or shown again. The panel closes only once the person confirms they saved it.
 */
function KeyPanel({ agentName, secret, onClosed }: { agentName: string; secret: string; onClosed: () => void }) {
  const { t } = useI18n();
  const id = useId();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [warn, setWarn] = useState(false);
  const tryClose = () => (saved ? onClosed() : setWarn(true));

  return (
    <Dialog open onOpenChange={(open) => !open && tryClose()}>
      <DialogContent showCloseButton={false} className="sm:max-w-lg" data-testid="delegate-key-panel">
        <DialogHeader>
          <DialogTitle>{t("delegates.keyTitle", { name: agentName })}</DialogTitle>
          <DialogDescription>{t("delegates.keyHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly value={secret} aria-label={t("delegates.keyLabel")} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} data-testid="delegate-key" />
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret);
                setCopied(true);
              } catch {
                toast.error(t("delegates.copyFailed"));
              }
            }}
          >
            {copied ? <Check aria-hidden /> : <ClipboardCheck aria-hidden />}
            {copied ? t("delegates.copied") : t("delegates.copy")}
          </Button>
        </div>
        <div className="flex items-start gap-2">
          <Checkbox id={`${id}-saved`} checked={saved} onCheckedChange={(v) => (setSaved(v === true), setWarn(false))} data-testid="delegate-key-saved" />
          <Label htmlFor={`${id}-saved`} className="leading-snug font-normal">
            {t("delegates.keySaved")}
          </Label>
        </div>
        {warn && <Refusal text={t("delegates.keyWarn")} />}
        <DialogFooter>
          <Button onClick={tryClose} disabled={!saved} data-testid="delegate-key-done">
            {t("delegates.keyDone")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Confirm = { title: string; body: string; action: string; destructive?: boolean; run: () => Promise<unknown> };

function AgentCard({ agent, own, onChanged, onKey }: { agent: DelegateAgent; own: boolean; onChanged: () => void; onKey: (key: string) => void }) {
  const { t, locale, formatDateTime } = useI18n();
  const services = useServices();
  const [granting, setGranting] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const live = agent.grants.filter((g) => grantState(g) === "active");
  const ended = agent.grants.filter((g) => grantState(g) !== "active");

  return (
    <Card data-testid={`delegate-${agent.id}`} className={cn(agent.disabled && "bg-muted/40")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-muted-foreground" aria-hidden />
            <h3 className="truncate font-semibold">{agent.name}</h3>
            {agent.disabled ? <Badge variant="outline">{t("delegates.disabled")}</Badge> : <Badge className="bg-success-soft text-success">{t("delegates.active")}</Badge>}
          </div>
          {agent.createdAt && <p className="mt-1 text-xs text-muted-foreground">{t("delegates.registered", { when: formatDateTime(agent.createdAt) })}</p>}
        </div>
        {!agent.disabled && (
          <div className="flex flex-wrap gap-2">
            {own && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setConfirm({
                    title: t("delegates.newKeyTitle", { name: agent.name }),
                    body: t("delegates.newKeyBody"),
                    action: t("delegates.newKey"),
                    run: async () => onKey((await services.delegates.newKey(agent.id)).key),
                  })
                }
              >
                <KeyRound aria-hidden />
                {t("delegates.newKey")}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              data-testid="delegate-disable"
              onClick={() =>
                setConfirm({
                  title: t("delegates.disableTitle", { name: agent.name }),
                  body: t("delegates.disableBody"),
                  action: t("delegates.disable"),
                  destructive: true,
                  run: () => services.delegates.disable(agent.id),
                })
              }
            >
              <X aria-hidden />
              {t("delegates.disable")}
            </Button>
          </div>
        )}
      </div>
      {refusal && <Refusal text={refusal} />}

      <div className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-medium">{t("delegates.grants")}</h4>
          {own && !agent.disabled && !granting && (
            <Button variant="ghost" size="sm" onClick={() => setGranting(true)} data-testid="delegate-grant-open">
              <Plus aria-hidden />
              {t("delegates.giveGrant")}
            </Button>
          )}
        </div>
        {live.length === 0 && ended.length === 0 && !granting && <p className="mt-2 text-sm text-muted-foreground">{t("delegates.noGrants")}</p>}
        <ul className="mt-2 space-y-2">
          {[...live, ...ended].map((g) => (
            <GrantRow
              key={g.id}
              grant={g}
              onRevoke={
                grantState(g) === "active" && !agent.disabled
                  ? () =>
                      setConfirm({
                        title: t("delegates.revokeTitle"),
                        body: grantSentence(t, locale, g, formatDate),
                        action: t("delegates.revoke"),
                        destructive: true,
                        run: () => services.delegates.revoke(g.id),
                      })
                  : undefined
              }
            />
          ))}
        </ul>
        {granting && <GrantForm agent={agent} onDone={() => (setGranting(false), onChanged())} onCancel={() => setGranting(false)} />}
      </div>

      <div className="mt-5">
        <h4 className="text-sm font-medium">{t("delegates.decisions")}</h4>
        {agent.decisions.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("delegates.noDecisions")}</p>
        ) : (
          <ul className="mt-2 divide-y rounded-lg border text-sm" data-testid="delegate-decisions">
            {agent.decisions.map((d) => (
              <DecisionRow key={d.id} decision={d} />
            ))}
          </ul>
        )}
      </div>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && !busy && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm?.destructive ? "destructive" : "default"}
              disabled={busy}
              data-testid="delegate-confirm"
              onClick={async (e) => {
                e.preventDefault();
                if (!confirm) return;
                setBusy(true);
                setRefusal(null);
                try {
                  await confirm.run();
                } catch (err) {
                  setRefusal(refusalOf(t, err));
                } finally {
                  setBusy(false);
                  setConfirm(null);
                  onChanged();
                }
              }}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {confirm?.action}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Plain words (#129): grants and decisions never show raw action names.
// ---------------------------------------------------------------------------

const formatDate = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(locale === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" }).format(new Date(iso));

function grantState(g: DelegateGrant): "active" | "expired" | "revoked" {
  if (g.revokedAt) return "revoked";
  if (g.expiresAt && new Date(g.expiresAt).getTime() <= Date.now()) return "expired";
  return "active";
}

function stepName(t: TFunction, step: StageKey | string) {
  if ((STAGE_KEYS as readonly string[]).includes(step)) return t(`stages.${step as StageKey}`);
  if (step === "uiux") return t("delegates.step.uiux");
  return step;
}

function actionWords(t: TFunction, action: DelegateAction | string) {
  return (DELEGATE_ACTIONS as readonly string[]).includes(action) ? t(`delegates.action.${action.replace(".", "_") as "approve"}`) : action;
}

function list(locale: string, items: string[], type: "conjunction" | "disjunction") {
  return new Intl.ListFormat(locale === "th" ? "th" : "en", { style: "long", type }).format(items);
}

/** "Can approve or ask for a revision on Requirements and Architecture in Office plant tracker until 28 Dec 2026." */
export function grantSentence(t: TFunction, locale: string, g: DelegateGrant, date: (iso: string, locale: string) => string) {
  const until = g.expiresAt ? t("delegates.until", { date: date(g.expiresAt, locale) }) : t("delegates.noEnd");
  if (g.everything) return t("delegates.everythingSentence", { until });
  return t("delegates.grantSentence", {
    actions: list(locale, g.actions.map((a) => actionWords(t, a)), "disjunction"),
    steps: g.steps.length ? t("delegates.onSteps", { steps: list(locale, g.steps.map((s) => stepName(t, s)), "conjunction") }) : t("delegates.onEveryStep"),
    where: g.newProjects || !g.project ? t("delegates.inNewProjects") : t("delegates.inProject", { project: g.project.name }),
    until,
  });
}

function GrantRow({ grant, onRevoke }: { grant: DelegateGrant; onRevoke?: () => void }) {
  const { t, locale } = useI18n();
  const state = grantState(grant);
  return (
    <li className={cn("flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm", state !== "active" && "text-muted-foreground")} data-testid="delegate-grant">
      <div className="min-w-0">
        <p>{grantSentence(t, locale, grant, formatDate)}</p>
        {grant.excludedPersonOnly.length > 0 && (
          <p className="mt-0.5 text-xs text-muted-foreground" data-testid="delegate-grant-excluded">
            {t("delegates.excluded", { steps: list(locale, grant.excludedPersonOnly.map((s) => stepName(t, s)), "conjunction") })}
          </p>
        )}
        {state !== "active" && (
          <p className="mt-0.5 text-xs">
            {state === "revoked" ? t("delegates.revokedOn", { date: formatDate(grant.revokedAt!, locale) }) : t("delegates.expired")}
          </p>
        )}
      </div>
      {onRevoke && (
        <Button variant="ghost" size="sm" className="shrink-0 text-destructive" onClick={onRevoke} data-testid="delegate-revoke">
          {t("delegates.revoke")}
        </Button>
      )}
    </li>
  );
}

function DecisionRow({ decision: d }: { decision: DelegateDecision }) {
  const { t, formatDateTime } = useI18n();
  const what = d.action ? t(`delegates.did.${(DELEGATE_ACTIONS as readonly string[]).includes(d.action) ? d.action.replace(".", "_") : "other"}` as "delegates.did.approve", { action: d.action }) : t("delegates.did.other", { action: "—" });
  const where = [d.step ? stepName(t, d.step) : null, d.project?.name].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-3 py-2">
      <div className="min-w-0">
        <p className={cn(d.refused && "text-destructive")}>
          {d.refused ? t("delegates.refusedWhat", { action: d.action ? actionWords(t, d.action) : "—" }) : what}
          {where && <span className="text-muted-foreground"> · {where}</span>}
        </p>
        {/* Owner, 19 Dec 2026: a delegate agent gives a reason for every decision; a refusal carries Org Brain's. */}
        {d.reason && (
          <p className="mt-0.5 text-xs text-muted-foreground" data-testid="delegate-decision-reason">
            {d.refused ? t("delegates.refusedReason", { reason: d.reason }) : t("delegates.decisionReason", { reason: d.reason })}
          </p>
        )}
      </div>
      {d.at ? (
        <time dateTime={d.at} className="shrink-0 text-xs text-muted-foreground">
          {formatDateTime(d.at)}
        </time>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">{t("status.unknown")}</span>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Give a grant
// ---------------------------------------------------------------------------

const DEFAULT_DAYS = 30;
const dateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function GrantForm({ agent, onDone, onCancel }: { agent: DelegateAgent; onDone: () => void; onCancel: () => void }) {
  const { t, locale, stageName } = useI18n();
  const services = useServices();
  const id = useId();
  const { data: projects } = useLive(() => services.projects.list(), []);
  // Owner, 19 Dec 2026: there is no "everything" grant. What the person may give comes from Org Brain for the
  // chosen project and steps; "Select all" ticks every eligible action. A new grant still starts narrow
  // (W0-6, 19 Dec 2026): answering questions and running checks, where eligible.
  const [project, setProject] = useState<string>("");
  const [allSteps, setAllSteps] = useState(true);
  const [steps, setSteps] = useState<StageKey[]>([]);
  const [actions, setActions] = useState<(DelegateAction | string)[]>([]);
  const [until, setUntil] = useState(() => dateInput(new Date(Date.now() + DEFAULT_DAYS * 86_400_000)));
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const scopeSteps = allSteps ? [] : steps;
  const scopeReady = !!project && (allSteps || steps.length > 0);
  const scopeKey = scopeReady ? JSON.stringify([project, scopeSteps]) : "";
  const [options, setOptions] = useState<{ key: string; list?: DelegableOption[]; error?: unknown } | null>(null);
  // The first read starts narrow; later reads keep what is ticked and still eligible.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!scopeKey) return;
    let live = true;
    const [p, s] = JSON.parse(scopeKey) as [string, StageKey[]];
    services.delegates.delegable(agent.id, { project: p, steps: s }).then(
      (list) => {
        if (!live) return;
        const choices = delegableChoices(list);
        setOptions({ key: scopeKey, list });
        setActions((ticked) => (started ? keepEligible(ticked, choices) : narrowDefault(choices)));
        setStarted(true);
      },
      (error) => live && setOptions({ key: scopeKey, error }),
    );
    return () => {
      live = false;
    };
    // `started` is read once per scope, not a reason to read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, agent.id, services]);
  const current = options?.key === scopeKey ? options : null;
  // Finishing a project's setup is offered only for new projects (Org Brain answers it as ineligible on one project).
  const choices = delegableChoices(current?.list ?? []).filter((c) => project === "new" || !(NEW_PROJECT_ACTIONS as readonly string[]).includes(c.action));
  const eligible = allEligible(choices);
  const ticked = actions.filter((a) => eligible.includes(a));

  const today = dateInput(new Date());
  // The end of the chosen day, in the person's own time zone.
  const expiresAt = until ? new Date(`${until}T23:59:59`).toISOString() : "";
  const ready = scopeReady && !!current?.list && ticked.length > 0 && !!until && until >= today;
  const preview: DelegateGrant | null = ready
    ? {
        id: "preview",
        project: project === "new" ? null : { id: project, name: projects?.find((p) => p.id === project)?.name ?? project },
        newProjects: project === "new",
        steps: scopeSteps,
        actions: ticked,
        expiresAt,
        excludedPersonOnly: [],
      }
    : null;
  const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));
  const blockedText = (c: (typeof choices)[number]) =>
    c.blocked
      .map((b) => (b.step ? t("delegates.form.blockedOn", { step: stepName(t, b.step), reason: b.reason ?? t("delegates.form.noReason") }) : t("delegates.form.blocked", { reason: b.reason ?? t("delegates.form.noReason") })))
      .join(" · ");

  return (
    <form
      className="mt-3 space-y-4 rounded-lg border bg-surface p-4"
      data-testid="delegate-grant-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setRefusal(null);
        try {
          await services.delegates.grant(agent.id, { project, steps: scopeSteps, actions: ticked, expiresAt });
          toast.success(t("delegates.granted"));
          onDone();
        } catch (err) {
          setRefusal(refusalOf(t, err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-muted-foreground">{t("delegates.form.intro")}</p>
      <div>
        <Label htmlFor={`${id}-project`} className="mb-1.5">
          {t("delegates.form.project")}
        </Label>
        <Select value={project} onValueChange={setProject}>
          <SelectTrigger id={`${id}-project`} className="w-full" data-testid="delegate-grant-project">
            <SelectValue placeholder={t("delegates.form.projectPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="new">{t("delegates.form.newProjects")}</SelectItem>
            {projects?.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{t("delegates.form.steps")}</legend>
        <div className="flex items-center gap-2">
          <Checkbox id={`${id}-all`} checked={allSteps} onCheckedChange={(v) => setAllSteps(v === true)} />
          <Label htmlFor={`${id}-all`} className="font-normal">
            {t("delegates.form.allSteps")}
          </Label>
        </div>
        {!allSteps && (
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {STAGE_KEYS.map((s) => (
              <div key={s} className="flex items-center gap-2">
                <Checkbox id={`${id}-${s}`} checked={steps.includes(s)} onCheckedChange={(v) => setSteps((x) => toggle(x, s, v === true))} />
                <Label htmlFor={`${id}-${s}`} className="font-normal">
                  {stageName(s)}
                </Label>
              </div>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset data-testid="delegate-grant-actions">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <legend className="text-sm font-medium">{t("delegates.form.actions")}</legend>
          {current?.list && eligible.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={eligible.every((a) => ticked.includes(a))}
              onClick={() => setActions(eligible)}
              data-testid="delegate-grant-select-all"
            >
              {t("delegates.form.selectAll")}
            </Button>
          )}
        </div>
        {!scopeReady ? (
          <p className="text-sm text-muted-foreground">{t("delegates.form.chooseScope")}</p>
        ) : current?.error ? (
          <Refusal text={`${t("delegates.form.optionsFailed")} ${refusalOf(t, current.error)}`} />
        ) : !current?.list ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t("delegates.form.loadingOptions")}
          </p>
        ) : choices.length === 0 || eligible.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="delegate-grant-none">
            {t("delegates.form.noneEligible")}
          </p>
        ) : null}
        {current?.list && choices.length > 0 && (
          <div className="mt-1 space-y-2">
            {choices.map((c) => {
              const key = c.action.replace(".", "_");
              const known = (DELEGATE_ACTIONS as readonly string[]).includes(c.action);
              return (
                <div key={c.action} className="flex items-start gap-2" data-testid={`delegate-grant-action-${key}`}>
                  <Checkbox
                    id={`${id}-${key}`}
                    className="mt-0.5"
                    checked={c.eligible && ticked.includes(c.action)}
                    disabled={!c.eligible}
                    onCheckedChange={(v) => setActions((x) => toggle(x, c.action, v === true))}
                    aria-describedby={c.eligible ? undefined : `${id}-${key}-why`}
                  />
                  <div className="min-w-0">
                    <Label htmlFor={`${id}-${key}`} className={cn("font-normal", !c.eligible && "text-muted-foreground")}>
                      {known ? t(`delegates.form.action.${key as "approve"}`) : c.action}
                    </Label>
                    {!c.eligible && (
                      <p id={`${id}-${key}-why`} className="mt-0.5 text-xs text-muted-foreground">
                        {blockedText(c)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </fieldset>

      <div>
        <Label htmlFor={`${id}-until`} className="mb-1.5">
          {t("delegates.form.until")}
        </Label>
        <Input id={`${id}-until`} type="date" min={today} value={until} onChange={(e) => setUntil(e.target.value)} className="w-48" />
      </div>

      {preview && (
        <p className="rounded-md bg-info-soft px-3 py-2 text-sm" data-testid="delegate-grant-preview">
          {grantSentence(t, locale, preview, formatDate)}
        </p>
      )}
      {refusal && <Refusal text={refusal} />}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={!ready || busy} data-testid="delegate-grant-submit">
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {t("delegates.giveGrant")}
        </Button>
      </div>
    </form>
  );
}
