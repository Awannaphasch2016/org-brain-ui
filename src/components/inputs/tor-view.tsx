"use client";

import Link from "next/link";
import { Download, ExternalLink, FileText, Paperclip } from "lucide-react";
import type { InputFileContent, InputNode } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useProject } from "@/components/project/project-context";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { Markdown } from "@/components/common/markdown";
import { Button } from "@/components/ui/button";
import { saveBlob } from "@/lib/download";

/** The TOR file among a project's inputs: intake/tor-source.md as Org Brain keeps it (ISO-4), else the first text file. */
export function findTor(nodes: InputNode[]): InputNode | undefined {
  const files = nodes.filter((n) => n.kind === "file");
  const intake = nodes.find((n) => n.kind === "folder" && n.name === "intake" && n.parentId === null);
  return (
    files.find((n) => n.name === "tor-source.md") ??
    files.find((n) => intake && n.parentId === intake.id) ??
    files.find((n) => /\.(md|txt)$/i.test(n.name))
  );
}

/**
 * The project's terms of reference (ISO-4, #23): the one TOR given at setup, read-only, as Org Brain keeps it
 * unchanged in intake/tor-source.md. Files attached to answers are listed below it.
 */
export function TorView({ inputHref }: { inputHref: (id: string) => string }) {
  const { t } = useI18n();
  const services = useServices();
  const { project } = useProject();
  const { data: nodes, error, loading, reload } = useProjectLive<InputNode[]>(project.id, () => services.inputs.list(project.id), [], ["inputs.updated"]);
  const tor = nodes ? findTor(nodes) : undefined;
  const { data: content } = useProjectLive<InputFileContent | null>(
    project.id,
    () => (tor ? services.inputs.get(project.id, tor.id) : Promise.resolve(null)),
    [tor?.id],
    ["inputs.updated"],
  );

  if (loading && !nodes) return <LoadingState />;
  if (!nodes) return <ErrorState error={error} onRetry={reload} />;
  if (!tor) return <EmptyState icon={FileText} title={t("tor.none")} hint={t("tor.noneHint")} />;

  const others = nodes.filter((n) => n.kind === "file" && n.id !== tor.id);
  return (
    <div className="space-y-4" data-testid="tor-view">
      <div className="rounded-lg border bg-background">
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
          <FileText className="size-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-[14rem] flex-1">
            <div className="truncate text-sm font-medium" data-testid="tor-name">
              intake/{tor.name}
            </div>
            <div className="text-xs text-muted-foreground">{t("tor.hint")}</div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const { filename, blob } = await services.inputs.download(project.id, tor.id);
              saveBlob(filename, blob);
            }}
          >
            <Download aria-hidden />
            {t("common.download")}
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href={inputHref(tor.id)}>
              <ExternalLink aria-hidden />
              {t("tor.open")}
            </Link>
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto px-4 py-3 text-sm scrollbar-thin" data-testid="tor-text">
          {content == null ? (
            <LoadingState />
          ) : /\.md$/i.test(tor.name) ? (
            <Markdown>{content.text ?? ""}</Markdown>
          ) : (
            <pre className="whitespace-pre-wrap font-sans">{content.text}</pre>
          )}
        </div>
      </div>
      {others.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("tor.attachments")}</h3>
          <ul className="divide-y rounded-md border">
            {others.map((n) => (
              <li key={n.id}>
                <Link href={inputHref(n.id)} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted">
                  <Paperclip className="size-3.5 text-muted-foreground" aria-hidden />
                  <span className="truncate">{n.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
