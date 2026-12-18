"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth, useUser } from "@clerk/nextjs";
import { toast } from "sonner";
import { Loader2, MailOpen } from "lucide-react";
import { I18nProvider, useI18n } from "@/i18n";
import { ServicesProvider, useServices } from "@/services/provider";
import { hasErrorReason } from "@/services/errors";
import { errorMessage, LoadingState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Landing page for invitation and sign-in links from Org Brain
 * (`/invite/<token>`). Reachable signed out, so it runs without the app
 * shell's session (a person who hasn't joined yet has no Org Brain session).
 * Accepting is one explicit click: a link preview must not consume the link.
 */
export function InvitePage() {
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  if (!mounted) return <InviteCardFrame />;
  return (
    <ServicesProvider>
      <I18nProvider>
        <InviteScreen />
      </I18nProvider>
    </ServicesProvider>
  );
}

function InviteCardFrame({ children }: { children?: React.ReactNode }) {
  return <section className="w-full max-w-sm rounded-xl border bg-background p-6 shadow-sm">{children}</section>;
}

function InviteScreen() {
  const { t } = useI18n();
  const { isLoaded, isSignedIn } = useAuth();
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(params.token ?? "");
  const back = encodeURIComponent(`/invite/${encodeURIComponent(token)}`);

  if (!isLoaded) {
    return (
      <InviteCardFrame>
        <LoadingState />
      </InviteCardFrame>
    );
  }

  return (
    <InviteCardFrame>
      <div className="mb-4 flex size-10 items-center justify-center rounded-full bg-accent">
        <MailOpen className="size-5 text-accent-foreground" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold">{t("invite.title")}</h1>
      {isSignedIn ? (
        <AcceptForm token={token} />
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{t("invite.signedOutHint")}</p>
          <div className="mt-6 flex flex-col gap-2">
            <Button size="lg" asChild>
              <Link href={`/sign-in?redirect_url=${back}`}>{t("invite.signIn")}</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link href={`/sign-up?redirect_url=${back}`}>{t("invite.signUp")}</Link>
            </Button>
          </div>
        </>
      )}
    </InviteCardFrame>
  );
}

function AcceptForm({ token }: { token: string }) {
  const { t } = useI18n();
  const { invitations, membership } = useServices();
  const { user } = useUser();
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const email = user?.primaryEmailAddress?.emailAddress;

  async function accept(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await invitations.accept(token, name.trim() || user?.fullName?.trim() || undefined, email);
      const session = await membership.getSession().catch(() => null);
      toast.success(session ? t("invite.joined", { organization: session.organization.name }) : t("invite.joinedFallback"));
      router.push("/");
    } catch (err) {
      setError(hasErrorReason(err, "invitation_closed") ? t("invite.closed") : errorMessage(t, err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={accept}>
      <p className="mt-1 text-sm text-muted-foreground">{t("invite.signedInHint")}</p>
      {email && <p className="mt-1 text-xs text-muted-foreground">{t("invite.signedInAs", { email })}</p>}
      <div className="mt-5">
        <Label htmlFor={id} className="mb-1.5">
          {t("invite.name")}
        </Label>
        <Input id={id} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-describedby={`${id}-hint`} />
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">
          {t("invite.nameHint")}
        </p>
      </div>
      {error && (
        <p role="alert" className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-6 w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden />}
        {busy ? t("invite.accepting") : t("invite.accept")}
      </Button>
    </form>
  );
}
