"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Maximize2, Minimize2, MonitorPlay, Paperclip, RotateCw, X } from "lucide-react";
import type { ComponentRef, PreviewInfo, PreviewTarget } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
import { useProject } from "@/components/project/project-context";
import { useWorkspace } from "@/components/workspace/workspace-context";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { HOST_SOURCE, parsePreviewMessage, type HostMessageBody } from "./protocol";

export function PreviewTab({ fullWidth, onFullWidthChange }: { fullWidth: boolean; onFullWidthChange: (v: boolean) => void }) {
  const { t } = useI18n();
  const services = useServices();
  const ws = useWorkspace();
  const { can } = useProject();
  const target: PreviewTarget = ws.stage === "design" ? "design" : "application";
  const { data: info, error, loading, reload } = useProjectLive<PreviewInfo>(
    ws.projectId,
    () => services.previews.get(ws.projectId, target),
    [target],
    ["preview.updated"],
  );
  // Design editing (selection) is only offered in the active Stage 4.
  const selectable = target === "design" && !ws.historical && can("design.instruct");

  useEffect(() => {
    if (!fullWidth) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onFullWidthChange(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullWidth, onFullWidthChange]);

  if (loading) return <LoadingState />;
  if (error && !info) return <ErrorState error={error} onRetry={reload} />;
  if (!info || info.status === "preparing" || !info.url) {
    return (
      <EmptyState
        icon={MonitorPlay}
        title={t("preview.preparing")}
        hint={target === "design" ? t("preview.designPreparing") : t("preview.preparingHint")}
        className="h-full"
      />
    );
  }
  return <PreviewFrame info={info} selectable={selectable} fullWidth={fullWidth} onFullWidthChange={onFullWidthChange} />;
}

function PreviewFrame({
  info,
  selectable,
  fullWidth,
  onFullWidthChange,
}: {
  info: PreviewInfo;
  selectable: boolean;
  fullWidth: boolean;
  onFullWidthChange: (v: boolean) => void;
}) {
  const { t } = useI18n();
  const ws = useWorkspace();
  const frame = useRef<HTMLIFrameElement>(null);
  const [screenId, setScreenId] = useState(info.screens[0]?.id ?? "home");
  const [path, setPath] = useState(info.screens[0]?.path ?? "/");
  const [ready, setReady] = useState(false);
  const expectedOrigin = info.origin ?? "";
  // Never broadcast to "*": without a declared origin, nothing is sent.
  const targetOrigin = expectedOrigin;

  const withScreen = (url: string | undefined, screen: string, extra?: Record<string, string>) => {
    const u = new URL(url ?? "", window.location.href);
    u.searchParams.set("screen", screen);
    for (const [k, v] of Object.entries(extra ?? {})) u.searchParams.set(k, v);
    return u.toString();
  };
  // The iframe reloads only for a new build or an explicit refresh; it keeps the current screen.
  const [frameState, setFrameState] = useState({ url: info.url, src: withScreen(info.url, screenId) });
  if (frameState.url !== info.url) {
    setFrameState({ url: info.url, src: withScreen(info.url, screenId) });
    setReady(false);
  }
  const src = frameState.src;
  const refresh = () => {
    setFrameState({ url: info.url, src: withScreen(info.url, screenId, { r: String(Date.now()) }) });
    setReady(false);
  };

  const post = useCallback(
    (msg: HostMessageBody) => {
      if (targetOrigin) frame.current?.contentWindow?.postMessage({ source: HOST_SOURCE, ...msg }, targetOrigin);
    },
    [targetOrigin],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const msg = parsePreviewMessage(event, frame.current?.contentWindow, expectedOrigin);
      if (!msg) return;
      if (msg.type === "ready" || msg.type === "navigated") {
        setScreenId(msg.screenId);
        setPath(msg.path);
        if (msg.type === "ready") setReady(true);
      } else if (msg.type === "selection") {
        ws.setSelection(msg.components);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [expectedOrigin, ws]);

  // Push configuration and current highlights after (re)load.
  useEffect(() => {
    if (!ready) return;
    post({ type: "configure", selectable });
    post({ type: "highlight", componentIds: ws.selection.filter((s) => s.screenId === screenId).map((s) => s.componentId) });
  }, [ready, selectable, ws.selection, screenId, post]);

  // External focus requests (references, comparisons).
  const lastFocus = useRef<number | null>(null);
  useEffect(() => {
    const f = ws.previewFocus;
    if (!f || !ready || lastFocus.current === f.nonce) return;
    lastFocus.current = f.nonce;
    if (info.screens.some((s) => s.id === f.screenId)) post({ type: "navigate", screenId: f.screenId });
    if (f.componentId) setTimeout(() => post({ type: "flash", componentId: f.componentId! }), 150);
  }, [ws.previewFocus, ready, info.screens, post]);

  const navigate = (id: string) => {
    setScreenId(id);
    post({ type: "navigate", screenId: id });
  };

  const attachSelection = () => {
    const merged = [...ws.attached];
    ws.selection.forEach((s) => !merged.some((m) => m.componentId === s.componentId) && merged.push(s));
    ws.setAttached(merged);
    ws.setSelection([]);
  };

  const buildLabel = info.target === "design" ? t("preview.designBuild", { id: info.buildId ?? "" }) : t("preview.verifiedBuild", { id: info.buildId ?? "" });

  return (
    <div className="flex h-full flex-col">
      <div role="toolbar" aria-label={t("preview.toolbar")} className="flex h-11 shrink-0 items-center gap-2 border-b bg-surface px-3">
        <Select value={screenId} onValueChange={navigate}>
          <SelectTrigger size="sm" className="w-48 bg-background" aria-label={t("preview.screen")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {info.screens.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border bg-background px-2.5 py-1 font-mono text-xs text-muted-foreground" aria-label={t("preview.location")}>
          <span className="truncate">{path}</span>
          <span className="ml-auto shrink-0 font-sans text-[11px]">{buildLabel}</span>
        </div>
        <ToolbarButton label={t("preview.refresh")} onClick={refresh}>
          <RotateCw aria-hidden />
        </ToolbarButton>
        <ToolbarButton label={fullWidth ? t("preview.exitFullWidth") : t("preview.fullWidth")} onClick={() => onFullWidthChange(!fullWidth)} pressed={fullWidth}>
          {fullWidth ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
        </ToolbarButton>
        <ToolbarButton label={t("preview.newTab")} onClick={() => window.open(withScreen(info.url, screenId, { standalone: "1" }), "_blank", "noopener")}>
          <ExternalLink aria-hidden />
        </ToolbarButton>
      </div>
      {info.newerBuildInProgress && (
        <p className="flex items-center gap-1.5 border-b bg-info-soft px-3 py-1.5 text-xs text-accent-foreground" role="status">
          <Loader2 className="size-3 animate-spin" aria-hidden />
          {t("preview.newerBuilding")}
        </p>
      )}
      {selectable && (
        <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3 text-xs">
          {ws.selection.length === 0 ? (
            <span className="text-muted-foreground">{t("preview.selectHint")}</span>
          ) : (
            <>
              <span className="font-medium" aria-live="polite">
                {t("preview.selected", { n: ws.selection.length })}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{ws.selection.map((s) => s.label).join(", ")}</span>
              <Button size="xs" onClick={attachSelection}>
                <Paperclip aria-hidden />
                {t("composer.attachSelection", { n: ws.selection.length })}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => ws.setSelection([])}>
                <X aria-hidden />
                {t("preview.clearSelection")}
              </Button>
            </>
          )}
        </div>
      )}
      <div className="relative min-h-0 flex-1 bg-muted/50 p-3">
        <iframe
          key={src}
          ref={frame}
          src={src}
          title={t("preview.frameTitle")}
          // Isolated document: separate component tree and styling scope. Real
          // previews are served from a separate origin; the mock runtime is
          // same-origin and reads simulated build data from browser storage.
          sandbox="allow-scripts allow-same-origin allow-forms"
          referrerPolicy="no-referrer"
          className="h-full w-full rounded-md border bg-white shadow-sm"
        />
      </div>
    </div>
  );
}

function ToolbarButton({ label, onClick, children, pressed }: { label: string; onClick: () => void; children: React.ReactNode; pressed?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" onClick={onClick} aria-label={label} aria-pressed={pressed}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export type { ComponentRef };
