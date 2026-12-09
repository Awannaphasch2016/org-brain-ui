"use client";

import Link from "next/link";
import { Check, Lock } from "lucide-react";
import type { StageKey } from "@/domain/types";
import { useI18n } from "@/i18n";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useProject } from "./project-context";

/** Compact, persistent nine-stage tracker. Completed = read-only history, future = locked. */
export function StageTracker({ viewing }: { viewing?: StageKey }) {
  const { t, stageName } = useI18n();
  const { project, stages } = useProject();

  return (
    <nav aria-label={t("stages.trackerLabel")}>
      <ol className="flex items-center gap-1">
        {stages.map((s, i) => {
          const isViewing = viewing === s.key;
          const label = `${t("common.stage", { n: s.number })}: ${stageName(s.key)} — ${
            s.status === "completed" ? t("stages.completed") : s.status === "active" ? t("stages.current") : t("stages.locked")
          }`;
          const pill = (
            <span
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-full border px-2 text-xs font-medium transition-colors",
                s.status === "completed" && "border-transparent bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                s.status === "active" && "border-primary bg-primary text-primary-foreground",
                s.status === "locked" && "border-dashed text-muted-foreground/70",
                isViewing && s.status === "completed" && "bg-accent text-accent-foreground ring-2 ring-primary/40",
                isViewing && s.status === "active" && "ring-2 ring-primary/30 ring-offset-1",
              )}
            >
              {s.status === "completed" ? (
                <Check className="size-3.5" aria-hidden />
              ) : s.status === "locked" ? (
                <Lock className="size-3" aria-hidden />
              ) : (
                <span className="flex size-4 items-center justify-center rounded-full bg-primary-foreground/20 text-[10px]">{s.number}</span>
              )}
              {/* Every stage shows a short name; the full name is in the tooltip and page header. */}
              <span className="whitespace-nowrap">
                {s.status === "active" ? "" : `${s.number} `}
                {t(`stagesShort.${s.key}`)}
              </span>
            </span>
          );
          return (
            <li key={s.key} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden className={cn("h-px w-2", s.status === "locked" ? "bg-border" : "bg-primary/40")} />}
              <Tooltip>
                <TooltipTrigger asChild>
                  {s.status === "locked" ? (
                    <span role="link" aria-disabled="true" aria-label={label} tabIndex={0} className="rounded-full">
                      {pill}
                    </span>
                  ) : (
                    <Link
                      href={`/projects/${project.id}/stages/${s.key}`}
                      aria-label={label}
                      aria-current={isViewing ? "step" : undefined}
                      className="rounded-full"
                    >
                      {pill}
                    </Link>
                  )}
                </TooltipTrigger>
                <TooltipContent>{label}</TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
