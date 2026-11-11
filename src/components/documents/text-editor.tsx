"use client";

import { useId } from "react";
import { useI18n } from "@/i18n";
import { Markdown } from "@/components/common/markdown";

/** Full-width split editor: source on the left, rendered preview on the right. */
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
  return (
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
}
