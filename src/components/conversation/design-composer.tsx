"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Loader2, SendHorizontal, SquareMousePointer, X } from "lucide-react";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProject } from "@/components/project/project-context";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { errorMessage } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/**
 * Stage 4 only: human-initiated design instructions through the existing
 * conversation. Instructions sent while the AI is busy are queued.
 */
export function DesignComposer({ reviewPending }: { reviewPending: boolean }) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { project } = useProject();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const aiBusy = project.status === "running";
  // Components selected in the preview but not yet attached are attached on send,
  // so an instruction about a selected component is never applied elsewhere.
  const pendingSelection = ws.selection.filter((s) => !ws.attached.some((a) => a.componentId === s.componentId));

  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await services.conversation.sendDesignInstruction(ws.projectId, { text, componentRefs: [...ws.attached, ...pendingSelection] });
      setText("");
      ws.setAttached([]);
      ws.setSelection([]);
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  if (reviewPending) {
    return <div className="border-t bg-background px-6 py-3 text-center text-xs text-muted-foreground">{t("composer.disabledReview")}</div>;
  }

  return (
    <div className="border-t bg-background px-6 py-3">
      <div className="mx-auto max-w-3xl">
        {ws.attached.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-1.5" aria-label={t("composer.attached")}>
            {ws.attached.map((c) => (
              <li key={c.componentId} className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-accent px-2 py-0.5 text-xs text-accent-foreground">
                <SquareMousePointer className="size-3" aria-hidden />
                {c.label}
                <button
                  type="button"
                  onClick={() => ws.setAttached(ws.attached.filter((a) => a.componentId !== c.componentId))}
                  aria-label={t("composer.removeAttachment", { label: c.label })}
                  className="rounded p-0.5 hover:bg-background"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label htmlFor={id} className="sr-only">
            {t("composer.label")}
          </label>
          <Textarea
            id={id}
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={t("composer.placeholder")}
            aria-describedby={`${id}-hint`}
            className="max-h-40 min-h-11 resize-y bg-background"
          />
          <Button type="submit" size="icon-lg" disabled={!text.trim() || busy} aria-label={t("composer.send")}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <SendHorizontal aria-hidden />}
          </Button>
        </form>
        <p id={`${id}-hint`} className="mt-1.5 text-[11px] text-muted-foreground">
          {pendingSelection.length > 0 && <>{t("composer.selectionWillAttach", { n: pendingSelection.length })} </>}
          {aiBusy ? t("composer.queuedHint") : t("composer.shortcut")}
        </p>
      </div>
    </div>
  );
}
