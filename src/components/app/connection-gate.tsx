"use client";

import { useEffect, useState, type ReactNode } from "react";
import { WifiOff, Loader2 } from "lucide-react";
import { useServices } from "@/services/provider";
import { useI18n } from "@/i18n";
import type { ConnectionState } from "@/domain/types";

/**
 * Blocking connection-error screen for persistent backend outages. Children
 * stay mounted underneath, so the last state is restored silently when the
 * connection returns.
 */
export function ConnectionGate({ children }: { children: ReactNode }) {
  const { system } = useServices();
  const { t } = useI18n();
  const [state, setState] = useState<ConnectionState>(() => system.getConnectionState());
  useEffect(() => system.subscribeConnection(setState), [system]);

  return (
    <>
      <div aria-hidden={state === "unavailable"} inert={state === "unavailable"} className="contents">
        {children}
      </div>
      {state === "unavailable" && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="conn-title"
          aria-describedby="conn-body"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-background/90 backdrop-blur-sm"
        >
          <div className="w-[420px] rounded-xl border bg-card p-8 text-center shadow-lg">
            <WifiOff className="mx-auto mb-4 size-10 text-muted-foreground" aria-hidden />
            <h2 id="conn-title" className="text-lg font-semibold">{t("connection.title")}</h2>
            <p id="conn-body" className="mt-2 text-sm text-muted-foreground">{t("connection.body")}</p>
            <p className="mt-6 inline-flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden /> {t("connection.retrying")}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
