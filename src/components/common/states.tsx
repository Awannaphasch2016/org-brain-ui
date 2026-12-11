"use client";

import type { ReactNode } from "react";
import { AlertCircle, Loader2, type LucideIcon } from "lucide-react";
import { useI18n, type TFunction } from "@/i18n";
import { isServiceError } from "@/services/errors";
import { cn } from "@/lib/utils";

export function errorMessage(t: TFunction, error: unknown) {
  if (isServiceError(error)) {
    const reason = error.details?.reason;
    if (reason === "not_ready") return t("errors.notReady");
    if (reason === "card_closed" || reason === "card_replaced") return t("errors.cardClosed");
    if (reason === "slack_account_needed" || reason === "no_thread") return t("errors.notOnWeb");
    return t(`errors.${error.code}`);
  }
  return t("errors.generic");
}

export function LoadingState({ label, className }: { label?: string; className?: string }) {
  const { t } = useI18n();
  return (
    <div role="status" className={cn("flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground", className)}>
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label ?? t("common.loading")}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 p-8 text-center", className)}>
      {Icon && (
        <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-muted">
          <Icon className="size-5 text-muted-foreground" aria-hidden />
        </div>
      )}
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const { t } = useI18n();
  const notFound = isServiceError(error, "not_found");
  const noPerm = isServiceError(error, "permission");
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center gap-2 p-8 text-center", className)}>
      <AlertCircle className="size-6 text-destructive" aria-hidden />
      <p className="text-sm font-medium">
        {notFound ? t("common.notFound") : noPerm ? t("common.noPermission") : t("common.errorTitle")}
      </p>
      <p className="text-sm text-muted-foreground">{errorMessage(t, error)}</p>
      {onRetry && !notFound && !noPerm && (
        <button type="button" onClick={onRetry} className="mt-2 text-sm font-medium text-primary underline-offset-4 hover:underline">
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}
