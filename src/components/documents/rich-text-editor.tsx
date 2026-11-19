"use client";

import type { ReactNode } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import {
  Bold,
  Columns3,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Redo2,
  Rows3,
  Table,
  TableColumnsSplit,
  TableRowsSplit,
  Trash2,
  Undo2,
} from "lucide-react";
import { useI18n, type TranslationKey } from "@/i18n";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Word-style editor for non-technical editors (PMs). Content is still stored
 * as Markdown: it is parsed on load and serialized on every change.
 */
/** The Markdown serializer HTML-escapes text (e.g. "&" → "&amp;"); keep plain characters in the stored Markdown. */
function decodeEntities(markdown: string) {
  return markdown.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " })[e] ?? _);
}

export function RichTextEditor({ value, onChange, label }: { value: string; onChange: (markdown: string) => void; label: string }) {
  const { t } = useI18n();
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false, underline: false }), TableKit.configure({ table: { resizable: false } }), Markdown],
    content: value,
    contentType: "markdown",
    immediatelyRender: false,
    onUpdate: ({ editor: e }) => onChange(decodeEntities(e.getMarkdown())),
    editorProps: {
      attributes: {
        class: "wwp-prose min-h-full px-12 py-10 outline-none",
        "aria-label": label,
        role: "textbox",
        "aria-multiline": "true",
      },
    },
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            h1: e.isActive("heading", { level: 1 }),
            h2: e.isActive("heading", { level: 2 }),
            h3: e.isActive("heading", { level: 3 }),
            p: e.isActive("paragraph") && !e.isActive("table"),
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            inTable: e.isActive("table"),
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  });

  if (!editor) return <div className="h-full bg-background" />;
  // Toolbar state can lag one render behind the editor instance.
  const s = state ?? { h1: false, h2: false, h3: false, p: false, bold: false, italic: false, bullet: false, ordered: false, quote: false, inTable: false, canUndo: false, canRedo: false };
  const chain = () => editor.chain().focus();

  return (
    <div className="flex h-full flex-col bg-background">
      <div role="toolbar" aria-label={t("viewer.formatting")} className="flex flex-wrap items-center gap-0.5 border-b bg-surface px-3 py-1.5">
        <Tool label="viewer.paragraph" active={s.p} onClick={() => chain().setParagraph().run()}>
          <Pilcrow />
        </Tool>
        <Tool label="viewer.heading1" active={s.h1} onClick={() => chain().toggleHeading({ level: 1 }).run()}>
          <Heading1 />
        </Tool>
        <Tool label="viewer.heading2" active={s.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
          <Heading2 />
        </Tool>
        <Tool label="viewer.heading3" active={s.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
          <Heading3 />
        </Tool>
        <Divider />
        <Tool label="viewer.bold" active={s.bold} onClick={() => chain().toggleBold().run()}>
          <Bold />
        </Tool>
        <Tool label="viewer.italic" active={s.italic} onClick={() => chain().toggleItalic().run()}>
          <Italic />
        </Tool>
        <Divider />
        <Tool label="viewer.bulletList" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>
          <List />
        </Tool>
        <Tool label="viewer.orderedList" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
          <ListOrdered />
        </Tool>
        <Tool label="viewer.quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()}>
          <Quote />
        </Tool>
        <Divider />
        <Tool label="viewer.insertTable" onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
          <Table />
        </Tool>
        {s.inTable && (
          <>
            <Tool label="viewer.addRow" onClick={() => chain().addRowAfter().run()}>
              <Rows3 />
            </Tool>
            <Tool label="viewer.addColumn" onClick={() => chain().addColumnAfter().run()}>
              <Columns3 />
            </Tool>
            <Tool label="viewer.deleteRow" onClick={() => chain().deleteRow().run()}>
              <TableRowsSplit />
            </Tool>
            <Tool label="viewer.deleteColumn" onClick={() => chain().deleteColumn().run()}>
              <TableColumnsSplit />
            </Tool>
            <Tool label="viewer.deleteTable" onClick={() => chain().deleteTable().run()}>
              <Trash2 />
            </Tool>
          </>
        )}
        <Divider />
        <Tool label="viewer.undo" disabled={!s.canUndo} onClick={() => chain().undo().run()}>
          <Undo2 />
        </Tool>
        <Tool label="viewer.redo" disabled={!s.canRedo} onClick={() => chain().redo().run()}>
          <Redo2 />
        </Tool>
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto my-6 max-w-4xl rounded-xl border bg-background shadow-xs">
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}

function Tool({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: TranslationKey;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-label={t(label)}
          aria-pressed={active}
          className={cn(
            "inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 [&_svg]:size-4",
            active && "bg-accent text-accent-foreground hover:bg-accent",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{t(label)}</TooltipContent>
    </Tooltip>
  );
}

function Divider() {
  return <span aria-hidden className="mx-1 h-5 w-px bg-border" />;
}
