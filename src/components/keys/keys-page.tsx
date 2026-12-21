"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, Plus } from "lucide-react";
import { canRoll, dopplerName, endOfBangkokDay, expiresSoon, expiryRange, isKeyName, type AccountKey } from "@/domain/account-keys";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useLive } from "@/hooks/use-live";
import { isServiceError } from "@/services/errors";
import { useSession } from "@/components/app/session";
import { EmptyState, ErrorState, LoadingState, errorMessage } from "@/components/common/states";
import { Card } from "@/components/settings/settings-page";
import { SecretKeyDialog } from "@/components/keys/secret-key-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

/** Org Brain's own refusal text is shown as it is (#226); anything else gets the app's wording. */
const refusal = (t: Parameters<typeof errorMessage>[0], err: unknown) =>
  isServiceError(err) && ["validation", "conflict", "not_found", "permission"].includes(err.code) && err.message ? err.message : errorMessage(t, err);

/**
 * Keys (org-brain-ui #226, Org Brain CD-073): the signed-in person's own account keys. A key lets
 * a platform agent run the `ob` command line as this person, with their permissions, in every
 * organisation they belong to. The secret is shown once, in SecretKeyDialog, and kept nowhere else.
 */
export function KeysPage() {
  const { t, formatDateTime } = useI18n();
  const services = useServices();
  const { session } = useSession();
  // Only platform owners (the Report page's people) save keys in the platform's Doppler.
  const platformOwner = session.capabilities.includes("report.read");
  const { data, error, loading, reload } = useLive(() => services.accountKeys.list(), []);
  const [showOld, setShowOld] = useState(false);
  const [made, setMade] = useState<{ name: string; secret: string } | null>(null);
  const [revoking, setRevoking] = useState<AccountKey | null>(null);
  const [rolling, setRolling] = useState<AccountKey | null>(null);
  const [busy, setBusy] = useState(false);

  const keys = data ?? [];
  const active = keys.filter((k) => k.status === "active");
  const old = keys.filter((k) => k.status !== "active");
  const shown = showOld ? keys : active;
  const notServed = isServiceError(error, "not_found");

  async function revoke(key: AccountKey) {
    setBusy(true);
    try {
      await services.accountKeys.revoke(key.id);
      toast.success(t("keys.revoked", { name: key.name }));
      setRevoking(null);
      await reload();
    } catch (err) {
      toast.error(refusal(t, err));
    } finally {
      setBusy(false);
    }
  }

  async function roll(key: AccountKey) {
    setBusy(true);
    try {
      const { key: next, secret } = await services.accountKeys.roll(key.id);
      setRolling(null);
      setMade({ name: next.name, secret });
      await reload();
    } catch (err) {
      setRolling(null);
      toast.error(refusal(t, err));
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto bg-background outline-none">
      <div className="mx-auto max-w-5xl space-y-6 px-6 py-8 lg:px-8">
        <div>
          <h1 className="font-sans text-2xl font-semibold">{t("keys.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("keys.subtitle")}</p>
        </div>

        <NewKey
          onMade={async (name, secret) => {
            setMade({ name, secret });
            await reload();
          }}
        />

        {loading ? (
          <LoadingState />
        ) : notServed ? (
          <EmptyState title={t("keys.notAvailable")} className="rounded-xl border bg-surface" />
        ) : error && !data ? (
          isServiceError(error, "permission") ? (
            <EmptyState title={refusal(t, error)} className="rounded-xl border bg-surface" />
          ) : (
            <ErrorState error={error} onRetry={reload} />
          )
        ) : (
          <Card title={t("keys.yourKeys", { n: active.length })}>
            {shown.length === 0 ? (
              <EmptyState title={t("keys.none")} />
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm" data-testid="account-keys">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("keys.name")}</th>
                      <th className="px-3 py-2 font-medium">{t("keys.made")}</th>
                      <th className="px-3 py-2 font-medium">{t("keys.expires")}</th>
                      <th className="px-3 py-2 font-medium">{t("keys.status")}</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shown.map((k) => (
                      <tr key={k.id} data-testid="account-key">
                        <td className="px-3 py-2 font-mono">{k.name}</td>
                        <td className="px-3 py-2 text-muted-foreground">{formatDateTime(k.createdAt)}</td>
                        <td className="px-3 py-2 text-muted-foreground">{k.expiresAt ? formatDateTime(k.expiresAt) : t("keys.never")}</td>
                        <td className="px-3 py-2">
                          {k.status === "active" && k.replacedBy ? (
                            <span className="text-muted-foreground" data-testid="key-replaced">
                              {t("keys.replaced", { at: k.expiresAt ? formatDateTime(k.expiresAt) : "" })}
                            </span>
                          ) : expiresSoon(k) ? (
                            <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300" data-testid="key-expires-soon">
                              {t("keys.expiresSoon")}
                            </Badge>
                          ) : (
                            <Badge variant={k.status === "active" ? "secondary" : "outline"} className={k.status === "active" ? "" : "text-muted-foreground"}>
                              {t(`keys.state.${k.status}`)}
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-2">
                            {canRoll(k) && (
                              <Button variant={expiresSoon(k) ? "default" : "outline"} size="sm" onClick={() => setRolling(k)}>
                                {t("keys.roll")}
                              </Button>
                            )}
                            {k.status === "active" && (
                              <Button variant="outline" size="sm" className="text-destructive" onClick={() => setRevoking(k)}>
                                {t("keys.revoke")}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {old.length > 0 && (
              <Button variant="link" size="sm" className="mt-2 px-0" onClick={() => setShowOld((v) => !v)}>
                {showOld ? t("keys.hideOld") : t("keys.showOld", { n: old.length })}
              </Button>
            )}
          </Card>
        )}
      </div>

      {made && (
        <SecretKeyDialog
          title={t("keys.copyTitle", { name: made.name })}
          hint={
            platformOwner ? (
              <>
                {t("keys.saveInDoppler.before")}
                <code className="rounded bg-muted px-1 font-mono text-foreground">{dopplerName(made.name)}</code>
                {t("keys.saveInDoppler.after")}
              </>
            ) : (
              t("keys.saveSafe")
            )
          }
          label={t("keys.secretLabel")}
          secret={made.secret}
          testId="account-key-secret"
          onClosed={() => setMade(null)}
        />
      )}

      <AlertDialog open={!!rolling} onOpenChange={(o) => !o && !busy && setRolling(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("keys.rollTitle", { name: rolling?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("keys.rollBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (rolling) void roll(rolling);
              }}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {t("keys.roll")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!revoking} onOpenChange={(o) => !o && !busy && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("keys.revokeTitle", { name: revoking?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("keys.revokeBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (revoking) void revoke(revoking);
              }}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {t("keys.revoke")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function NewKey({ onMade }: { onMade: (name: string, secret: string) => Promise<void> }) {
  const { t } = useI18n();
  const services = useServices();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [expires, setExpires] = useState(false);
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const range = useMemo(() => expiryRange(), []);
  const nameOk = isKeyName(name);
  const ready = nameOk && (!expires || !!date) && !busy;

  async function make() {
    setBusy(true);
    setProblem(null);
    try {
      const { key, secret } = await services.accountKeys.create({ name, ...(expires && date ? { expiresAt: endOfBangkokDay(date) } : {}) });
      setOpen(false);
      setName("");
      setExpires(false);
      setDate("");
      await onMade(key.name, secret);
    } catch (err) {
      setProblem(refusal(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title={t("keys.newTitle")} description={t("keys.actsAsYou")}>
      {!open ? (
        <Button onClick={() => setOpen(true)} data-testid="new-account-key">
          <Plus aria-hidden />
          {t("keys.new")}
        </Button>
      ) : (
        <form
          className="grid max-w-xl gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void make();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="key-name">{t("keys.name")}</Label>
            <Input id="key-name" value={name} autoFocus autoComplete="off" spellCheck={false} placeholder="zoe" className="font-mono" onChange={(e) => setName(e.target.value.trim())} aria-invalid={!!name && !nameOk} />
            <p className={`text-xs ${name && !nameOk ? "text-destructive" : "text-muted-foreground"}`}>{t("keys.nameHint")}</p>
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-2">
              <Checkbox id="key-expires" checked={expires} onCheckedChange={(v) => setExpires(v === true)} />
              <Label htmlFor="key-expires" className="font-normal">
                {t("keys.setExpiry")}
              </Label>
            </div>
            {expires && <Input type="date" min={range.min} max={range.max} value={date} onChange={(e) => setDate(e.target.value)} className="w-48" aria-label={t("keys.expires")} />}
            <p className="text-xs text-muted-foreground">{expires ? t("keys.expiryHint") : t("keys.noExpiry")}</p>
          </div>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={!ready}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
              {t("keys.make")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => (setOpen(false), setProblem(null))} disabled={busy}>
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
