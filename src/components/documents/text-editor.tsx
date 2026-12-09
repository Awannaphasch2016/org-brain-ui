"use client";

import { useId, useState } from "react";
import { FileCode2, FileText } from "lucide-react";
import { useI18n } from "@/i18n";
import { Markdown } from "@/components/common/markdown";
import { cn } from "@/lib/utils";
import { RichTextEditor } from "./rich-text-editor";

/**
 * Full-width editor. Markdown documents open in a Word-style visual editor
 * by default, with a switch to the Markdown source (split with a preview).
 * Other text files use a plain editor.
 */
export function TextEditor({
  value,
  onChange,
  markdown,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  markdown: boolean;
  label: string;
}) {
  const { t } = useI18n();
  const id = useId();
  const [mode, setMode] = useState<"visual" | "markdown">("visual");

  const source = (
    <div className={markdown ? "grid h-full grid-cols-2" : "h-full"}>
      <div className="flex h-full flex-col border-r bg-background">
        <label htmlFor={id} className="border-b px-4 py-1.5 text-xs font-medium text-muted-foreground">
          {t("viewer.editor")} — {label}
        </label>
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck
          className="flex-1 resize-none bg-background p-5 font-mono text-[13px] leading-6 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />
      </div>
      {markdown && (
        <div className="flex h-full flex-col">
          <p className="border-b bg-surface px-4 py-1.5 text-xs font-medium text-muted-foreground">{t("viewer.preview")}</p>
          <div className="flex-1 overflow-y-auto bg-background p-8 scrollbar-thin">
            <Markdown>{value}</Markdown>
          </div>
        </div>
      )}
    </div>
  );

  if (!markdown) return source;

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b bg-background px-3 py-1.5" role="radiogroup" aria-label={t("viewer.editorMode")}>
        {(
          [
            { id: "visual", Icon: FileText, label: t("viewer.visual") },
            { id: "markdown", Icon: FileCode2, label: t("viewer.markdown") },
          ] as const
        ).map(({ id: m, Icon, label: l }) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
              mode === m && "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {l}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {mode === "visual" ? <RichTextEditor key="visual" value={value} onChange={onChange} label={label} /> : source}
      </div>
    </div>
  );
}
