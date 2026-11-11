"use client";

import Link from "next/link";
import { Code2, ExternalLink, FileText, MonitorPlay, Paperclip } from "lucide-react";
import type { Reference } from "@/domain/types";
import { useWorkspace } from "@/components/workspace/workspace-context";

const CHIP =
  "inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-accent-foreground";

export function ReferenceChip({ reference }: { reference: Reference }) {
  const ws = useWorkspace();
  const label = <span className="truncate">{reference.label}</span>;
  switch (reference.kind) {
    case "document":
      return (
        <Link href={ws.documentHref(reference.targetId)} className={CHIP}>
          <FileText className="size-3.5 shrink-0 text-primary" aria-hidden />
          {label}
        </Link>
      );
    case "input":
      return (
        <Link href={ws.inputHref(reference.targetId)} className={CHIP}>
          <Paperclip className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          {label}
        </Link>
      );
    case "preview":
      return (
        <button type="button" onClick={() => ws.focusPreview(reference.targetId)} className={CHIP}>
          <MonitorPlay className="size-3.5 shrink-0 text-primary" aria-hidden />
          {label}
        </button>
      );
    case "code":
      return (
        <button type="button" onClick={() => ws.focusCode(reference.targetId)} className={CHIP}>
          <Code2 className="size-3.5 shrink-0 text-primary" aria-hidden />
          {label}
        </button>
      );
    case "external": {
      const href = reference.targetId === "settings:credentials" ? `/projects/${ws.projectId}/settings?section=credentials` : reference.targetId;
      const internal = href.startsWith("/");
      return (
        <Link href={href} className={CHIP} target={internal ? undefined : "_blank"} rel={internal ? undefined : "noreferrer"}>
          <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          {label}
        </Link>
      );
    }
  }
}

export function ReferenceList({ references }: { references: Reference[] }) {
  if (!references.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {references.map((r) => (
        <li key={`${r.kind}:${r.targetId}`} className="max-w-full">
          <ReferenceChip reference={r} />
        </li>
      ))}
    </ul>
  );
}
