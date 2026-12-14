"use client";

import { SignOutButton, useUser } from "@clerk/nextjs";
import { CircleAlert, KeyRound, Lock, type LucideIcon } from "lucide-react";
import { useI18n } from "@/i18n";
import { isServiceError } from "@/services/errors";
import { Button } from "@/components/ui/button";
import { Logo } from "./logo";

type GateKind = "no_access" | "signed_out" | "unreachable";

/** Which page to show when the session can't be loaded (Figma screens 35, 35b, 35c, 35d). */
export function gateKind(error: unknown): GateKind {
  if (isServiceError(error, "permission")) return "no_access";
  if (isServiceError(error, "unauthenticated")) return "signed_out";
  return "unreachable";
}

const ICON: Record<GateKind, LucideIcon> = { no_access: Lock, signed_out: KeyRound, unreachable: CircleAlert };

/**
 * Shown instead of the app when the session can't be loaded. Before this the app
 * kept its loading skeleton forever, a blank page with no way to sign out (owner,
 * 15 Dec 2026). Every case says why nothing is shown and offers Sign out.
 */
export function SessionGate({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  const { user } = useUser();
  const kind = gateKind(error);
  const Icon = ICON[kind];
  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const here = typeof window === "undefined" ? "/" : window.location.pathname + window.location.search;

  const signOut = (variant: "default" | "outline") => (
    <SignOutButton redirectUrl="/sign-in">
      <Button variant={variant} size="lg" className="w-full sm:w-auto" data-testid="gate-sign-out">
        {t("gate.signOut")}
      </Button>
    </SignOutButton>
  );
  const retry = (variant: "default" | "outline") => (
    <Button variant={variant} size="lg" className="w-full sm:w-auto" onClick={onRetry} data-testid="gate-retry">
      {t("gate.tryAgain")}
    </Button>
  );

  return (
    <div className="flex h-screen flex-col bg-surface" data-testid={`session-gate-${kind}`}>
      <header className="flex h-14 shrink-0 items-center border-b bg-background px-4">
        <Logo />
      </header>
      <main id="main" className="flex flex-1 items-center justify-center overflow-y-auto px-5 py-10">
        <div role="alert" className="flex w-full max-w-md flex-col items-center gap-4 text-center">
          <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-muted">
            <Icon className="size-6 text-muted-foreground" />
          </span>
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{t(`gate.${kind}.title`)}</h1>
          <p className="text-sm text-muted-foreground">{t(`gate.${kind}.body`)}</p>
          {email ? (
            <p className="inline-flex max-w-full items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-xs">
              <span className="text-muted-foreground">{t("gate.signedInAs")}</span>
              <span className="truncate font-medium">{email}</span>
            </p>
          ) : null}
          <div className="mt-1 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            {kind === "no_access" ? (
              <>
                {signOut("default")}
                {retry("outline")}
              </>
            ) : kind === "signed_out" ? (
              <>
                <SignOutButton redirectUrl={`/sign-in?redirect_url=${encodeURIComponent(here)}`}>
                  <Button size="lg" className="w-full sm:w-auto" data-testid="gate-sign-in-again">
                    {t("gate.signInAgain")}
                  </Button>
                </SignOutButton>
                {signOut("outline")}
              </>
            ) : (
              <>
                {retry("default")}
                {signOut("outline")}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
