"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { STAGE_KEYS, type StageKey, type StageRecording } from "@/domain/types";
import { useI18n } from "@/i18n";

/**
 * After Approve, Org Brain records the approval before the next step starts (D11, #29).
 * Shown at the end of the conversation, below the folded history, so it is visible
 * whether or not the approved card is expanded.
 */
export function RecordingNotice({ stage, recording }: { stage: StageKey; recording: StageRecording }) {
  const { t, stageName } = useI18n();
  const next = STAGE_KEYS[STAGE_KEYS.indexOf(stage) + 1];
  if (recording.state === "blocked") {
    return (
      <p className="flex items-start gap-1.5 rounded-md border border-destructive/20 bg-danger-soft px-3 py-2 text-sm text-destructive" role="alert" data-testid="recording-notice">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t("review.recordingBlocked", { reason: recording.reason ?? "" })}
      </p>
    );
  }
  return (
    <p className="flex items-center gap-1.5 pl-1 text-sm text-muted-foreground" role="status" data-testid="recording-notice">
      <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
      {next ? t("review.recording", { next: stageName(next) }) : t("review.recordingLast")}
    </p>
  );
}
