"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Loader2, Lock, OctagonPause } from "lucide-react";
import type { DelegationPause } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useSession } from "@/components/app/session";
import { errorMessage } from "@/components/common/states";
import { isServiceError } from "@/services/errors";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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

/** Org Brain's own message for a refusal; the generic wording only when it sent none. */
function refusal(t: ReturnType<typeof useI18n>["t"], err: unknown) {
  return isServiceError(err) && err.code !== "unavailable" && err.message && /\s/.test(err.message) ? err.message : errorMessage(t, err);
}

/** "Paused by Nida · 19 Dec 2026, 10:00": unknown parts are shown as unknown, never guessed. */
function ByLine({ pause }: { pause: DelegationPause }) {
  const { t, formatDateTime } = useI18n();
  if (pause.state !== "paused") return null;
  return (
    <p className="mt-0.5 text-xs text-muted-foreground" data-testid="stop-switch-by">
      {t("delegates.stop.byLine", { name: pause.by?.name ?? t("status.unknown"), when: pause.at ? formatDateTime(pause.at) : t("status.unknown") })}
    </p>
  );
}

/**
 * The stop switch for delegate agents (owner, 19 Dec 2026; org-brain GLOSSARY.md): one toggle,
 * "Pause all delegate agents", with who paused them and when, and a confirmation each way. Read by
 * every member; switched by an organization admin or the platform owner (`mayChange`), otherwise
 * shown disabled with the reason. Org Brain enforces it; this only asks.
 */
export function StopSwitchCard({ pause, onChanged, className }: { pause: DelegationPause | undefined; onChanged: (next: DelegationPause) => void; className?: string }) {
  const { t } = useI18n();
  const services = useServices();
  const { session } = useSession();
  const id = useId();
  const [asking, setAsking] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const organization = pause?.organization?.name ?? session.organization.name;
  const paused = pause?.state === "paused";
  const unknown = !pause || pause.state === "unknown";
  const mayChange = pause?.mayChange === true;

  return (
    <section className={cn("min-w-0 rounded-xl border bg-background p-4 md:p-6", paused && "border-warning/40", className)} aria-labelledby={`${id}-title`} data-testid="stop-switch">
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("delegates.stop.title")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("delegates.stop.hint", { organization })}</p>
      <div className="mt-4 flex items-start justify-between gap-4 rounded-lg border px-3 py-3">
        <div className="min-w-0">
          <Label htmlFor={`${id}-switch`} className="font-medium">
            {t("delegates.stop.label")}
          </Label>
          <p className="mt-0.5 text-sm" role="status" data-testid="stop-switch-state">
            {unknown ? t("delegates.stop.unknown") : paused ? t("delegates.stop.paused") : t("delegates.stop.active")}
          </p>
          {pause && <ByLine pause={pause} />}
        </div>
        <Switch
          id={`${id}-switch`}
          checked={paused}
          disabled={!mayChange || unknown || busy}
          onCheckedChange={(on) => setAsking(on)}
          aria-describedby={!mayChange ? `${id}-why` : undefined}
          data-testid="stop-switch-toggle"
        />
      </div>
      {pause && !mayChange && (
        <p id={`${id}-why`} className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="stop-switch-not-allowed">
          <Lock className="size-3.5 shrink-0" aria-hidden />
          {t("delegates.stop.notAllowed")}
        </p>
      )}

      <AlertDialog open={asking !== null} onOpenChange={(o) => !o && !busy && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking ? t("delegates.stop.pauseTitle", { organization }) : t("delegates.stop.resumeTitle", { organization })}</AlertDialogTitle>
            <AlertDialogDescription>{asking ? t("delegates.stop.pauseBody") : t("delegates.stop.resumeBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant={asking ? "destructive" : "default"}
              disabled={busy}
              data-testid="stop-switch-confirm"
              onClick={async (e) => {
                e.preventDefault();
                if (asking === null) return;
                setBusy(true);
                try {
                  const next = await services.delegationControls.setPaused(session.organization.id, asking);
                  onChanged(next);
                  toast.success(asking ? t("delegates.stop.pausedDone") : t("delegates.stop.resumedDone"));
                } catch (err) {
                  toast.error(refusal(t, err));
                } finally {
                  setBusy(false);
                  setAsking(null);
                }
              }}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {asking ? t("delegates.stop.pause") : t("delegates.stop.resume")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** The state banner on the Delegate agents page while the stop switch is on. */
export function PausedBanner({ pause }: { pause: DelegationPause | undefined }) {
  const { t } = useI18n();
  const { session } = useSession();
  if (pause?.state !== "paused") return null;
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm" data-testid="delegates-paused-banner">
      <OctagonPause className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0">
        <p className="font-medium">{t("delegates.stop.banner", { organization: pause.organization?.name ?? session.organization.name })}</p>
        <ByLine pause={pause} />
      </div>
    </div>
  );
}
