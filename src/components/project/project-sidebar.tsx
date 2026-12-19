"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, Plus, Search } from "lucide-react";
import type { ProjectStatus } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useSession } from "@/components/app/session";

const COLLAPSE_KEY = "wewebplus.sidebar.collapsed";

const DOT: Record<ProjectStatus, string> = {
  running: "bg-primary",
  waiting_for_human: "bg-attention",
  in_review: "bg-attention",
  recording: "bg-primary",
  finalizing: "bg-primary",
  completed: "bg-success",
  failed: "bg-destructive",
  cancelled: "bg-muted-foreground/50",
  rejected: "bg-destructive",
  unknown: "bg-muted-foreground/50",
};

export function ProjectSidebar({ activeProjectId }: { activeProjectId: string }) {
  const { t } = useI18n();
  const { session } = useSession();
  // D7: hidden without project.create (Home explains why).
  const canCreate = session.capabilities.includes("project.create");
  const services = useServices();
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  const { data } = useLive(() => services.projects.list(), [], (cb) => services.projects.subscribeList(cb));
  const projects = useMemo(
    () =>
      [...(data ?? [])]
        .sort((a, b) => (b.lastAccessedAt ?? b.createdAt).localeCompare(a.lastAccessedAt ?? a.createdAt))
        .filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase())),
    [data, query],
  );

  return (
    <nav
      aria-label={t("sidebar.label")}
      className={cn("hidden shrink-0 flex-col border-r bg-surface transition-[width] duration-150 md:flex", collapsed ? "w-14" : "w-64")}
    >
      <div className={cn("flex items-center gap-2 p-2", collapsed ? "flex-col" : "justify-between")}>
        {!collapsed && <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("sidebar.label")}</h2>}
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          {canCreate && (
          <SidebarTip label={t("home.create")} show={collapsed}>
            <Link
              href="/projects/new"
              aria-label={t("home.create")}
              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Plus className="size-4" aria-hidden />
            </Link>
          </SidebarTip>
          )}
          <SidebarTip label={collapsed ? t("sidebar.expand") : t("sidebar.collapse")} show>
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? t("sidebar.expand") : t("sidebar.collapse")}
              aria-expanded={!collapsed}
              className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
            </button>
          </SidebarTip>
        </div>
      </div>
      {!collapsed && (
        <div className="relative px-3 pb-2">
          <Search className="pointer-events-none absolute left-5.5 top-2 size-4 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("sidebar.search")}
            aria-label={t("sidebar.search")}
            className="h-8 bg-background pl-8"
          />
        </div>
      )}
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3 scrollbar-thin">
        {projects.map((p) => {
          const active = p.id === activeProjectId;
          const label = `${p.name} — ${t(`status.${p.status}`)}${p.pendingForMe ? `, ${t("sidebar.pending", { n: p.pendingForMe })}` : ""}`;
          return (
            <li key={p.id}>
              <SidebarTip label={label} show={collapsed}>
                <Link
                  href={`/projects/${p.id}/stages/${p.currentStage}`}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? label : undefined}
                  className={cn(
                    "relative flex items-center gap-2.5 rounded-md text-sm transition-colors hover:bg-muted",
                    collapsed ? "size-10 justify-center" : "px-2.5 py-2",
                    active && "bg-accent font-medium text-accent-foreground hover:bg-accent",
                  )}
                >
                  {collapsed ? (
                    <span className="flex size-7 items-center justify-center rounded-md border bg-background text-xs font-semibold">
                      {p.name.slice(0, 1).toUpperCase()}
                    </span>
                  ) : (
                    <>
                      <span className={cn("size-2 shrink-0 rounded-full", DOT[p.status])} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    </>
                  )}
                  {p.pendingForMe > 0 &&
                    (collapsed ? (
                      <span className="absolute right-0.5 top-0.5 size-2.5 rounded-full bg-attention ring-2 ring-surface" aria-hidden />
                    ) : (
                      <span
                        className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning"
                        aria-label={t("sidebar.pending", { n: p.pendingForMe })}
                      >
                        {p.pendingForMe}
                      </span>
                    ))}
                </Link>
              </SidebarTip>
            </li>
          );
        })}
        {!collapsed && projects.length === 0 && <li className="px-2.5 py-2 text-sm text-muted-foreground">{t("sidebar.noResults")}</li>}
      </ul>
    </nav>
  );
}

function SidebarTip({ label, show, children }: { label: string; show: boolean; children: React.ReactElement }) {
  if (!show) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
