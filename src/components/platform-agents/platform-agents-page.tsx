"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, ExternalLink, MessageSquare } from "lucide-react";
import type { PlatformAgent, PlatformAgentMessage, PlatformAgentState, PlatformAgentsReport } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { isServiceError } from "@/services/errors";
import { useSession } from "@/components/app/session";
import { ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { everyWhileVisible } from "@/lib/visible-interval";

/** POST /web/platform-agents/:name/messages takes 1 to 4000 characters, trimmed. */
const MAX_MESSAGE = 4000;

/** The page reloads itself this often; a platform agent's heartbeat is 30 s. */
const REFRESH_MS = 30_000;

const STATE_STYLE: Record<PlatformAgentState, { pill: string; dot: string }> = {
  working: { pill: "bg-success-soft text-success", dot: "bg-success" },
  idle: { pill: "bg-warning-soft text-warning", dot: "bg-warning" },
  silent: { pill: "bg-danger-soft text-destructive", dot: "bg-destructive" },
  no_session: {
    pill: "bg-muted text-muted-foreground",
    dot: "bg-muted-foreground",
  },
};

const display = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/**
 * Platform agents: the AI workers that build and run Org Brain (org-brain GLOSSARY.md).
 * A platform owner can message one that has a session; it reads the message as the owner's own words.
 * Not the delegate agents an organization registers in Settings.
 */
export function PlatformAgentsPage() {
  const { t, relativeTime } = useI18n();
  const services = useServices();
  const { data, error, loading, reload } = useLive(
    () => services.platformAgents.get(),
    [],
    (onChange) => everyWhileVisible(onChange, REFRESH_MS),
  );

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-surface outline-none">
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{t("platformAgents.title")}</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("platformAgents.subtitle")}</p>
          </div>
          {data ? (
            <p className="text-xs text-muted-foreground" data-testid="platform-agents-updated">
              {t("platformAgents.updated", {
                time: relativeTime(data.updatedAt),
              })}
            </p>
          ) : null}
        </div>
        {loading ? <LoadingState /> : error && !data ? <ErrorState error={error} onRetry={reload} /> : data ? <Report report={data} stale={Boolean(error)} /> : null}
      </div>
    </main>
  );
}

function Report({ report, stale }: { report: PlatformAgentsReport; stale: boolean }) {
  const { t, relativeTime } = useI18n();
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  // Platform owners only. Org Brain has the last word: a 403 on send hides the boxes.
  const [forbidden, setForbidden] = useState(false);
  const canMessage = session.capabilities.includes("report.read") && !forbidden;
  const rowProps = { canMessage, onForbidden: () => setForbidden(true) };
  const present = report.agents.filter((agent) => agent.state !== "no_session");
  const absent = report.agents.filter((agent) => agent.state === "no_session");
  const absentWaiting = absent.reduce((sum, agent) => sum + agent.waiting, 0);

  return (
    <div className="mt-6 space-y-5">
      {stale ? <p className="rounded-lg bg-warning-soft px-4 py-2.5 text-sm text-warning">{t("platformAgents.stale")}</p> : null}
      {report.needsYou.length > 0 ? (
        <section aria-labelledby="needs-you" className="rounded-xl bg-danger-soft px-4 py-3" data-testid="platform-agents-needs-you">
          <h2 id="needs-you" className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <span aria-hidden className="size-2.5 rounded-full bg-destructive" />
            {t(report.needsYou.length === 1 ? "platformAgents.needsYouOne" : "platformAgents.needsYouMany", { n: report.needsYou.length })}
          </h2>
          <ul className="mt-1 space-y-1 pl-[18px]">
            {report.needsYou.map((item) => (
              <li key={item.id} className="text-sm">
                <TaskTitle title={item.title} url={item.url} />
                <span className="text-muted-foreground">
                  {" · "}
                  {t("platformAgents.onHoldBy", { name: display(item.agent) })}
                  {item.since ? ` · ${relativeTime(item.since)}` : ""}
                  {item.reason ? ` · ${item.reason}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label={t("platformAgents.title")} className="overflow-hidden rounded-xl border bg-card">
        <div className="hidden grid-cols-[200px_140px_minmax(0,1fr)_320px] gap-4 border-b bg-surface px-5 py-2.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground lg:grid">
          <span>{t("platformAgents.colAgent")}</span>
          <span>{t("platformAgents.colState")}</span>
          <span>{t("platformAgents.colWorkingOn")}</span>
          <span>{t("platformAgents.colNote")}</span>
        </div>
        {report.agents.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted-foreground">{t("platformAgents.none")}</p>
        ) : (
          <ul className="divide-y">
            {present.map((agent) => (
              <AgentRow key={agent.name} agent={agent} {...rowProps} />
            ))}
            {absent.length > 0 ? (
              <li>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpen((value) => !value)}
                  className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-muted-foreground hover:bg-muted/60 focus-visible:outline-offset-[-2px] lg:px-5"
                  data-testid="platform-agents-absent"
                >
                  {open ? <ChevronDown className="size-4 shrink-0" aria-hidden /> : <ChevronRight className="size-4 shrink-0" aria-hidden />}
                  <span>
                    {t(absent.length === 1 ? "platformAgents.absentOne" : "platformAgents.absentMany", { n: absent.length })}
                    {absentWaiting > 0 ? ` · ${t("platformAgents.tasksWaiting", { n: absentWaiting })}` : ""}
                  </span>
                </button>
                {open ? (
                  <ul className="divide-y border-t">
                    {absent.map((agent) => (
                      <AgentRow key={agent.name} agent={agent} {...rowProps} />
                    ))}
                  </ul>
                ) : null}
              </li>
            ) : null}
          </ul>
        )}
      </section>

      {report.unclaimed.count > 0 ? (
        <p className="flex flex-wrap items-center gap-x-2 text-sm" data-testid="platform-agents-unclaimed">
          <span aria-hidden className="size-2 rounded-full bg-attention" />
          <span className="font-medium">{t(report.unclaimed.count === 1 ? "platformAgents.unclaimedOne" : "platformAgents.unclaimedMany", { n: report.unclaimed.count })}</span>
          {report.unclaimed.oldestAt ? (
            <span className="text-xs text-muted-foreground">
              ·{" "}
              {t("platformAgents.oldest", {
                time: relativeTime(report.unclaimed.oldestAt),
              })}
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

function TaskTitle({ title, url, className }: { title: string; url: string | null; className?: string }) {
  const { t } = useI18n();
  if (!url) return <span className={className}>{title}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className={cn("underline-offset-2 hover:underline", className)}>
      {title}
      {"\u00A0"}
      <ExternalLink className="inline size-3.5 align-[-2px] text-muted-foreground" aria-hidden />
      <span className="sr-only"> {t("platformAgents.opensNewTab")}</span>
    </a>
  );
}

function AgentRow({ agent, canMessage, onForbidden }: { agent: PlatformAgent; canMessage: boolean; onForbidden: () => void }) {
  const { t, relativeTime } = useI18n();
  const [writing, setWriting] = useState(false);
  const [sent, setSent] = useState<PlatformAgentMessage[]>([]);
  // A platform agent without a session cannot read the bus: Org Brain answers 404.
  const messageable = canMessage && agent.state !== "no_session";
  const style = STATE_STYLE[agent.state];
  const name = display(agent.name);
  const lastFinished = agent.lastFinished ? t("platformAgents.lastFinished", { title: agent.lastFinished.title }) : "";

  const headline = agent.task ? agent.task.title : t(`platformAgents.nothing.${agent.state}`);
  const detail = agent.task
    ? t("platformAgents.started", { time: relativeTime(agent.task.since) })
    : [
        agent.since
          ? t(`platformAgents.since.${agent.state}`, {
              time: relativeTime(agent.since),
            })
          : "",
        agent.state === "no_session" && agent.waiting > 0 ? t("platformAgents.tasksWaiting", { n: agent.waiting }) : lastFinished,
      ]
        .filter(Boolean)
        .join(" · ");

  return (
    <li className="grid grid-cols-1 gap-x-4 gap-y-1.5 px-4 py-3.5 lg:grid-cols-[200px_140px_minmax(0,1fr)_320px] lg:items-center lg:px-5" data-testid={`platform-agent-${agent.name}`}>
      <div className="flex items-center justify-between gap-3 lg:contents">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
            {name.charAt(0)}
          </span>
          <span className="flex min-w-0 items-baseline gap-2 lg:block">
            <span className="block truncate text-sm font-semibold">{name}</span>
            {agent.role ? <span className="block truncate text-xs text-muted-foreground">{display(agent.role)}</span> : null}
          </span>
        </div>
        <div>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", style.pill)}>
            <span aria-hidden className={cn("size-1.5 rounded-full", style.dot)} />
            {t(`platformAgents.state.${agent.state}`)}
          </span>
        </div>
      </div>
      <div className="min-w-0">
        {agent.task ? <TaskTitle title={headline} url={agent.task.url} className="block text-sm font-medium" /> : <span className="block text-sm text-muted-foreground">{headline}</span>}
        {detail ? <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span> : null}
      </div>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          {agent.note ? (
            <>
              <span className="block text-sm lg:text-sm">{agent.note.text}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{relativeTime(agent.note.at)}</span>
            </>
          ) : (
            <span aria-hidden className="hidden text-sm text-muted-foreground lg:block">
              —
            </span>
          )}
        </div>
        {messageable && !writing ? (
          <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => setWriting(true)} data-testid={`message-${agent.name}`}>
            <MessageSquare className="size-3.5" aria-hidden />
            {t("platformAgents.message")}
          </Button>
        ) : null}
      </div>
      {sent.length > 0 ? (
        <ul className="space-y-1 lg:col-span-4" aria-label={t("platformAgents.sentList", { name })}>
          {sent.map((m) => (
            <li key={m.id} className="rounded-lg bg-surface px-3 py-2 text-sm">
              <span className="text-xs text-muted-foreground">{t("platformAgents.youWrote", { time: relativeTime(m.sentAt) })}</span>
              <span className="mt-0.5 block whitespace-pre-wrap">{m.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {messageable && writing ? (
        <MessageForm
          agent={agent}
          onCancel={() => setWriting(false)}
          onSent={(m) => {
            setSent((list) => [...list, m]);
            setWriting(false);
          }}
          onForbidden={onForbidden}
        />
      ) : null}
    </li>
  );
}

function MessageForm({ agent, onCancel, onSent, onForbidden }: { agent: PlatformAgent; onCancel: () => void; onSent: (m: PlatformAgentMessage) => void; onForbidden: () => void }) {
  const { t } = useI18n();
  const services = useServices();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const name = display(agent.name);
  const body = text.trim();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body || body.length > MAX_MESSAGE || sending) return;
    setSending(true);
    try {
      onSent(await services.platformAgents.message(agent.name, body));
      toast.success(t("platformAgents.sent", { name }));
    } catch (error) {
      if (isServiceError(error) && error.code === "permission") {
        onForbidden();
        toast.error(t("platformAgents.notOwner"));
      } else if (isServiceError(error) && error.code === "not_found" && error.details?.reason === "not_available") {
        toast.error(t("platformAgents.notAvailable"));
      } else if (isServiceError(error) && error.code === "not_found") {
        toast.error(t("platformAgents.gone", { name }));
      } else if (isServiceError(error) && error.code === "unavailable") {
        toast.error(t("platformAgents.busDown"));
      } else {
        toast.error(errorMessage(t, error));
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={send} className="rounded-lg border bg-background p-3 lg:col-span-4" data-testid={`message-form-${agent.name}`}>
      <Textarea
        autoFocus
        aria-label={t("platformAgents.messageTo", { name })}
        placeholder={t("platformAgents.messageTo", { name })}
        value={text}
        maxLength={MAX_MESSAGE}
        onChange={(e) => setText(e.target.value)}
        rows={3}
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{t("platformAgents.asYourWords", { name })}</p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t("platformAgents.cancel")}
          </Button>
          <Button type="submit" size="sm" disabled={!body || sending}>
            {t("platformAgents.send")}
          </Button>
        </div>
      </div>
    </form>
  );
}
