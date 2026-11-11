"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, FileX2 } from "lucide-react";
import { useI18n } from "@/i18n";
import { useProject } from "@/components/project/project-context";
import { EmptyState } from "@/components/common/states";
import { Button } from "@/components/ui/button";

/** Full-width document viewing/editing frame with contextual navigation back. */
export function ViewerShell({
  title,
  meta,
  actions,
  notice,
  children,
}: {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
  notice?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const backHref = useBackHref();
  return (
    <>
      <header className="flex shrink-0 items-center gap-3 border-b bg-background px-5 py-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href={backHref}>
            <ArrowLeft aria-hidden />
            {t("viewer.backToWorkspace")}
          </Link>
        </Button>
        <div className="h-6 w-px bg-border" aria-hidden />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{title}</h1>
          {meta && <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">{meta}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      </header>
      {notice}
      <main id="main" tabIndex={-1} className="min-h-0 flex-1 overflow-hidden bg-surface outline-none">
        {children}
      </main>
    </>
  );
}

export function useBackHref() {
  const params = useSearchParams();
  const { project } = useProject();
  const from = params.get("from");
  return from && from.startsWith("/") && !from.startsWith("//") && !from.startsWith("/\\") ? from : `/projects/${project.id}/stages/${project.currentStage}?tab=deliverables`;
}

export function UnavailableFile() {
  const { t } = useI18n();
  const router = useRouter();
  const back = useBackHref();
  return (
    <ViewerShell title={t("viewer.unavailable")}>
      <EmptyState
        icon={FileX2}
        title={t("viewer.unavailable")}
        hint={t("viewer.unavailableHint")}
        className="h-full"
        action={<Button onClick={() => router.push(back)}>{t("viewer.backToWorkspace")}</Button>}
      />
    </ViewerShell>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning"; children: ReactNode }) {
  return (
    <div
      role="status"
      className={`shrink-0 border-b px-5 py-2 text-sm ${tone === "warning" ? "bg-warning-soft text-warning" : "bg-info-soft text-accent-foreground"}`}
    >
      {children}
    </div>
  );
}
