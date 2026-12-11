"use client";

import Link from "next/link";
import { Settings } from "lucide-react";
import type { StageKey } from "@/domain/types";
import { useI18n } from "@/i18n";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { useSession } from "@/components/app/session";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useProject } from "./project-context";
import { StageTracker } from "./stage-tracker";

export function ProjectHeader({ viewing }: { viewing?: StageKey }) {
  const { t, stageName } = useI18n();
  const { project, stages, can } = useProject();
  const { userById, roleById } = useSession();
  const stageNo = project.stages.findIndex((s) => s.key === project.currentStage) + 1;

  return (
    <header className="shrink-0 border-b bg-background px-5 pb-3 pt-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold leading-tight">{project.name}</h1>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            <span className="sr-only">{t("header.currentStage")}: </span>
            {t("common.stage", { n: stageNo })} · {stageName(project.currentStage)}
          </p>
        </div>
        <StatusBadge status={project.status} blocked={stages.find((s) => s.key === project.currentStage)?.recording?.state === "blocked"} />
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex items-center rounded-full p-0.5 hover:bg-muted"
              aria-label={`${t("header.members")} (${t("header.membersCount", { n: project.members.length })})`}
            >
              <span className="flex -space-x-1.5">
                {project.members.slice(0, 4).map((m) => (
                  <UserAvatar key={m.userId} user={userById(m.userId)} size="sm" />
                ))}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-0">
            <div className="border-b px-4 py-3 text-sm font-medium">{t("header.members")}</div>
            <ul className="max-h-72 overflow-y-auto py-1">
              {project.members.map((m) => {
                const u = userById(m.userId);
                return (
                  <li key={m.userId} className="flex items-center gap-3 px-4 py-2">
                    <UserAvatar user={u} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{u?.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{roleById(m.roleId)?.name}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </PopoverContent>
        </Popover>
        {can("settings.view") && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" asChild>
                <Link href={`/projects/${project.id}/settings`} aria-label={t("header.settings")}>
                  <Settings aria-hidden />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("header.settings")}</TooltipContent>
          </Tooltip>
        )}
      </div>
      <div className="mt-3 overflow-x-auto scrollbar-thin">
        <StageTracker viewing={viewing} />
      </div>
    </header>
  );
}
