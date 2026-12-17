"use client";

import Link from "next/link";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import type { GoalsReport, PlatformAgentsReport, WaitingItem } from "@/domain/types";
import { KindChip, Mark, Marks } from "@/components/goals/goals-page";
import { waitingHref } from "@/components/waiting/waiting-page";
import { cn } from "@/lib/utils";

const NEEDS_YOU_SHOWN = 4;

/**
 * Home for a platform owner (first release step 6; Figma "Karant.ai and WeWebPlus · all screens",
 * Home frame 158:199): what needs the owner, the goals, and which platform agents are working.
 * Each part reads its own route and fails on its own, so one missing route never blanks Home.
 */
export function HomeBriefing() {
  const { formatDateTime } = useI18n();
  return (
    <section className="mb-10 grid gap-10 lg:grid-cols-[1fr_380px]" aria-label="briefing">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{formatDateTime(new Date().toISOString())}</p>
        <HomeGoals />
      </div>
      <aside className="min-w-0 lg:border-l lg:pl-6">
        <NeedsYou />
        <AgentsRunning />
      </aside>
    </section>
  );
}

function useSafe<T>(load: () => Promise<T>, subscribe?: (onChange: () => void) => () => void) {
  const { data, error } = useLive(load, [], subscribe);
  return { data, failed: Boolean(error) };
}

function NeedsYou() {
  const { t, stageName, relativeTime } = useI18n();
  const services = useServices();
  const { data, failed } = useSafe<WaitingItem[]>(
    () => services.waiting.list(),
    (onChange) => services.waiting.subscribe(onChange),
  );
  const items = [...(data ?? [])].sort((a, b) => a.waitingSince.localeCompare(b.waitingSince));
  return (
    <div>
      <h2 className="border-b-[length:var(--rule-weight)] border-rule pb-2 text-[17px] font-semibold">{t("home.needsYou")}</h2>
      {failed ? (
        <p className="py-3 text-sm text-muted-foreground">{t("home.partUnavailable")}</p>
      ) : !data ? null : items.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">{t("home.nothingNeedsYou")}</p>
      ) : (
        <ol>
          {items.slice(0, NEEDS_YOU_SHOWN).map((item, i) => {
            const href = waitingHref(item) ?? item.url ?? "/waiting";
            const where = [item.project?.name, item.step ? stageName(item.step) : null, t("home.waitingSince", { time: relativeTime(item.waitingSince) })].filter(Boolean).join(" · ");
            return (
              <li key={item.id} className="flex gap-3 border-b py-3">
                <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", i === 0 ? "bg-warning text-white" : "border text-muted-foreground")}>{i + 1}</span>
                <span className="min-w-0">
                  <Link href={href} className="block text-sm font-medium hover:underline">
                    {item.summary}
                  </Link>
                  <span className="block text-xs text-muted-foreground">{where}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {items.length > NEEDS_YOU_SHOWN && (
        <Link href="/waiting" className="mt-2 inline-block text-xs text-primary hover:underline">
          {t("home.allWaiting", { n: items.length })}
        </Link>
      )}
    </div>
  );
}

function AgentsRunning() {
  const { t } = useI18n();
  const services = useServices();
  const { data, failed } = useSafe<PlatformAgentsReport>(() => services.platformAgents.get());
  const working = (data?.agents ?? []).filter((a) => a.state === "working");
  const others = (data?.agents ?? []).filter((a) => a.state === "idle");
  return (
    <div className="mt-8">
      <h2 className="border-b-[length:var(--rule-weight)] border-rule pb-2 text-[17px] font-semibold">{t("home.agentsRunning")}</h2>
      {failed ? (
        <p className="py-3 text-sm text-muted-foreground">{t("home.partUnavailable")}</p>
      ) : !data ? null : (
        <>
          <div className="flex items-center justify-between pt-3 text-xs font-medium">
            <span>{t("home.working")}</span>
            <span className="text-muted-foreground tabular-nums">{working.length}</span>
          </div>
          <ul className="mt-1.5 space-y-1.5 border-b pb-3">
            {working.length === 0 && <li className="text-xs text-muted-foreground">{t("home.noneWorking")}</li>}
            {working.map((a) => (
              <li key={a.name} className="grid grid-cols-[80px_1fr] gap-2 text-sm">
                <span className="flex items-center gap-2 capitalize">
                  <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                  {a.name}
                </span>
                <span className="truncate text-xs leading-5 text-muted-foreground" title={a.task?.title}>
                  {a.task?.title}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between pt-3 text-xs font-medium">
            <span>{t("home.idle")}</span>
            <span className="text-muted-foreground tabular-nums">{others.length}</span>
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground capitalize">{others.map((a) => a.name).join(", ") || "—"}</p>
          <Link href="/platform-agents" className="mt-2 inline-block text-xs text-primary hover:underline">
            {t("home.allAgents")}
          </Link>
        </>
      )}
    </div>
  );
}

function HomeGoals() {
  const { t } = useI18n();
  const services = useServices();
  const { data, failed } = useSafe<GoalsReport>(() => services.goals.list());
  return (
    <div className="mt-4">
      <h2 className="text-[17px] font-semibold">{t("home.goals")}</h2>
      <p className="mt-1 flex gap-4 text-[11px] text-muted-foreground">
        {(["nothing_yet", "produced", "verified"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <Mark state={s} />
            {t(`home.legend.${s}`)}
          </span>
        ))}
      </p>
      {failed ? (
        <p className="py-3 text-sm text-muted-foreground">{t("home.partUnavailable")}</p>
      ) : !data ? null : data.goals.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">{t("home.noGoals")}</p>
      ) : (
        <ol className="mt-3 border-t-[length:var(--rule-weight)] border-rule">
          {data.goals.map((g) => {
            const owners = [...new Set(g.evidence.map((e) => e.producedBy).filter((x): x is string => Boolean(x) && x !== "owner"))];
            return (
              <li key={g.key} className="border-b">
                <Link href={`/goals?goal=${g.key}`} className="grid grid-cols-[28px_1fr] items-center gap-3 py-3 hover:bg-muted/40 sm:grid-cols-[28px_1fr_auto_auto_150px]">
                  <span className="text-xl font-semibold tabular-nums">{g.number}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{g.name}</span>
                    <span className="block text-xs text-muted-foreground">{g.deadline ?? t("home.noDeadline")}</span>
                  </span>
                  <span className="hidden sm:block">
                    <KindChip kind={g.kind} />
                  </span>
                  <span className="hidden items-center gap-2 text-xs whitespace-nowrap text-muted-foreground sm:flex">
                    <Marks evidence={g.evidence} />
                    {t("home.verified", { n: g.verified, total: g.total })}
                  </span>
                  <span className="hidden truncate text-xs text-muted-foreground sm:block">{owners.map((o) => o.charAt(0).toUpperCase() + o.slice(1)).join(" · ") || t("home.noAgent")}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
