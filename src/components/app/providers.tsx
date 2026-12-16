"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { ServicesProvider } from "@/services/provider";
import { I18nProvider } from "@/i18n";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConnectionGate } from "./connection-gate";
import { SessionProvider } from "./session";
import { BrandProvider } from "./brand-provider";
import { AppSkeleton } from "./app-skeleton";

/**
 * Client-only application root. The mock adapter keeps state in browser
 * storage, so rendering waits for mount to avoid hydration mismatches.
 */
export function Providers({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  if (!mounted) return <AppSkeleton />;
  return (
    <ServicesProvider>
      <I18nProvider>
        <TooltipProvider delayDuration={300}>
          <ConnectionGate>
            <SessionProvider fallback={<AppSkeleton />}>
              <BrandProvider>{children}</BrandProvider>
            </SessionProvider>
          </ConnectionGate>
        </TooltipProvider>
      </I18nProvider>
    </ServicesProvider>
  );
}
