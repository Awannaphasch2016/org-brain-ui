"use client";

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { useI18n } from "@/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type NameDialogProps = {
  open: boolean;
  title: string;
  label: string;
  initial?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void> | void;
  onOpenChange: (o: boolean) => void;
};

export function NameDialog(props: NameDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Content unmounts when closed, so form state resets on every open. */}
        <NameForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function NameForm({ title, label, initial = "", submitLabel, onSubmit, onOpenChange }: NameDialogProps) {
  const { t } = useI18n();
  const id = useId();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return setError(t("common.required"));
        setBusy(true);
        try {
          await onSubmit(name.trim());
          onOpenChange(false);
        } catch (err) {
          setError(err instanceof Error ? err.message : t("errors.generic"));
        } finally {
          setBusy(false);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="my-4">
        <Label htmlFor={id} className="mb-1.5">
          {label}
        </Label>
        <Input
          id={id}
          value={name}
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${id}-e` : undefined}
        />
        {error && (
          <p id={`${id}-e`} role="alert" className="mt-1 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

type MoveDialogProps = {
  open: boolean;
  name: string;
  options: { id: string | null; path: string }[];
  current: string | null;
  onSubmit: (folderId: string | null) => Promise<void> | void;
  onOpenChange: (o: boolean) => void;
};

export function MoveDialog(props: MoveDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <MoveForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function MoveForm({ name, options, current, onSubmit, onOpenChange }: MoveDialogProps) {
  const { t } = useI18n();
  const id = useId();
  const [value, setValue] = useState<string>(current ?? "__root");
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("inputs.moveTitle", { name })}</DialogTitle>
      </DialogHeader>
      <div className="my-2">
        <Label htmlFor={id} className="mb-1.5">
          {t("inputs.moveTo")}
        </Label>
        <Select value={value} onValueChange={setValue}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.id ?? "__root"} value={o.id ?? "__root"}>
                {o.id === null ? `/ (${t("common.rootFolder")})` : o.path}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {error && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("common.cancel")}
        </Button>
        <Button
          onClick={async () => {
            try {
              await onSubmit(value === "__root" ? null : value);
              onOpenChange(false);
            } catch (err) {
              setError(err instanceof Error ? err.message : t("errors.generic"));
            }
          }}
        >
          {t("common.move")}
        </Button>
      </DialogFooter>
    </>
  );
}

export function DeleteDialog({
  open,
  name,
  isFolder,
  onConfirm,
  onOpenChange,
}: {
  open: boolean;
  name: string;
  isFolder: boolean;
  onConfirm: () => Promise<void> | void;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("inputs.deleteTitle", { name })}</AlertDialogTitle>
          <AlertDialogDescription>{isFolder ? t("inputs.deleteFolder") : t("inputs.deleteFile")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => onConfirm()}>
            {t("common.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DuplicateDialog({
  open,
  name,
  onChoose,
  onOpenChange,
}: {
  open: boolean;
  name: string;
  onChoose: (strategy: "replace" | "rename") => void;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("inputs.duplicateTitle", { name })}</DialogTitle>
          <DialogDescription>{t("inputs.duplicateDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button variant="secondary" onClick={() => onChoose("rename")}>
            {t("inputs.renameNew")}
          </Button>
          <Button onClick={() => onChoose("replace")}>{t("inputs.replaceExisting")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
