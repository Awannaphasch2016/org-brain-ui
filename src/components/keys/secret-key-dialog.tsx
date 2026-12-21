"use client";

import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Check, ClipboardCheck, TriangleAlert } from "lucide-react";
import { useI18n } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * A key's secret, shown exactly once (Delegate agents #129, account keys #226). It lives only in
 * this dialog's state: never stored, logged or shown again. The dialog closes only once the
 * person ticks that they saved it.
 */
export function SecretKeyDialog({
  title,
  hint,
  label,
  secret,
  testId,
  onClosed,
}: {
  title: string;
  hint: ReactNode;
  label: string;
  secret: string;
  /** data-testid prefix: "<testId>-panel", "<testId>", "<testId>-saved", "<testId>-done". */
  testId: string;
  onClosed: () => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [warn, setWarn] = useState(false);
  const tryClose = () => (saved ? onClosed() : setWarn(true));

  return (
    <Dialog open onOpenChange={(open) => !open && tryClose()}>
      <DialogContent showCloseButton={false} className="sm:max-w-lg" data-testid={`${testId}-panel`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div>{hint}</div>
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input readOnly value={secret} aria-label={label} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} data-testid={testId} />
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret);
                setCopied(true);
              } catch {
                toast.error(t("delegates.copyFailed"));
              }
            }}
          >
            {copied ? <Check aria-hidden /> : <ClipboardCheck aria-hidden />}
            {copied ? t("delegates.copied") : t("delegates.copy")}
          </Button>
        </div>
        <div className="flex items-start gap-2">
          <Checkbox id={`${id}-saved`} checked={saved} onCheckedChange={(v) => (setSaved(v === true), setWarn(false))} data-testid={`${testId}-saved`} />
          <Label htmlFor={`${id}-saved`} className="leading-snug font-normal">
            {t("delegates.keySaved")}
          </Label>
        </div>
        {warn && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-danger-soft px-3 py-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{t("delegates.keyWarn")}</span>
          </p>
        )}
        <DialogFooter>
          <Button onClick={tryClose} disabled={!saved} data-testid={`${testId}-done`}>
            {t("delegates.keyDone")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
