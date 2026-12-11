"use client";

import { AlertTriangle, CheckCircle2, CircleDot, Clock, Loader2, MessageCircleQuestion, XCircle } from "lucide-react";
import type { ProjectStatus } from "@/domain/types";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

const STYLES: Record<ProjectStatus, { cls: string; Icon: typeof CircleDot; spin?: boolean }> = {
  running: { cls: "bg-info-soft text-accent-foreground border-primary/15", Icon: Loader2, spin: true },
  waiting_for_human: { cls: "bg-warning-soft text-warning border-warning/20", Icon: MessageCircleQuestion },
  in_review: { cls: "bg-warning-soft text-warning border-warning/20", Icon: Clock },
  recording: { cls: "bg-info-soft text-accent-foreground border-primary/15", Icon: Loader2, spin: true },
  finalizing: { cls: "bg-info-soft text-accent-foreground border-primary/15", Icon: Loader2, spin: true },
  completed: { cls: "bg-success-soft text-success border-success/20", Icon: CheckCircle2 },
  failed: { cls: "bg-danger-soft text-destructive border-destructive/20", Icon: AlertTriangle },
  cancelled: { cls: "bg-muted text-muted-foreground border-border", Icon: XCircle },
  rejected: { cls: "bg-danger-soft text-destructive border-destructive/20", Icon: XCircle },
};

/** `blocked`: the step's approval cannot be recorded (recording_blocked, D11); only meaningful with status "recording". */
export function StatusBadge({ status, blocked, className }: { status: ProjectStatus; blocked?: boolean; className?: string }) {
  const { t } = useI18n();
  const isBlocked = status === "recording" && blocked;
  const s = isBlocked ? STYLES.failed : STYLES[status];
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium", s.cls, className)}>
      <s.Icon className={cn("size-3.5", s.spin && "animate-spin motion-reduce:animate-none")} aria-hidden />
      {isBlocked ? t("status.recordingBlocked") : t(`status.${status}`)}
    </span>
  );
}
