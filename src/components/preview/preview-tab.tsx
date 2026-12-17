"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Maximize2, Minimize2, MonitorPlay, RotateCw } from "lucide-react";
import type { PreviewInfo } from "@/domain/types";
import { useI18n } from "@/i18n";
import { useServices } from "@/services/provider";
import { useProjectLive } from "@/hooks/use-live";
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
  // Previews start at Build. Each verified Build has its own preview deployment: the
  // newest is shown by default (Testing and UAT run against it); older ones stay selectable.
  const [buildId, setBuildId] = useState<string | undefined>(undefined);
  const { data: info, error, loading, reload } = useProjectLive<PreviewInfo>(
    ws.projectId,
    () => services.previews.get(ws.projectId, "application", buildId),
    [buildId],
    ["preview.updated"],
  );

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
        hint={t("preview.preparingHint")}
        className="h-full"
      />
    );
  }
  return <PreviewFrame info={info} fullWidth={fullWidth} onFullWidthChange={onFullWidthChange} onBuildChange={setBuildId} />;
}

function PreviewFrame({
  info,
  fullWidth,
  onFullWidthChange,
  onBuildChange,
}: {
  info: PreviewInfo;
  fullWidth: boolean;
  onFullWidthChange: (v: boolean) => void;
  onBuildChange: (buildId: string | undefined) => void;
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
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [expectedOrigin]);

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

  const buildLabel = info.live ? t("preview.liveSite") : t("preview.verifiedBuild", { id: info.buildId ?? "" });
  const builds = info.builds ?? [];
  const latest = info.latestBuildId ?? info.buildId;
  const olderBuild = !!info.buildId && !!latest && info.buildId !== latest;
  const buildName = (id: string) => (id === latest ? t("preview.latestBuild", { id }) : id);

  return (
    <div className="flex h-full flex-col">
      <div role="toolbar" aria-label={t("preview.toolbar")} className="flex h-11 shrink-0 items-center gap-2 border-b bg-surface px-3">
        <Select value={screenId} onValueChange={navigate}>
          <SelectTrigger size="sm" className={`${(info.builds?.length ?? 0) > 1 ? "w-36" : "w-48"} bg-background`} aria-label={t("preview.screen")}>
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
        <div className="flex min-w-20 flex-1 items-center gap-2 rounded-md border bg-background px-2.5 py-1 font-mono text-xs text-muted-foreground" aria-label={t("preview.location")}>
          <span className="truncate">{path}</span>
          {builds.length <= 1 && <span className="ml-auto shrink-0 font-sans text-[11px]">{buildLabel}</span>}
        </div>
        {builds.length > 1 && (
          <Select value={info.buildId} onValueChange={(v) => onBuildChange(v === latest ? undefined : v)}>
            <SelectTrigger size="sm" className="w-36 bg-background" aria-label={t("preview.build")} data-testid="preview-build-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...builds].reverse().map((b) => (
                <SelectItem key={b.buildId} value={b.buildId}>
                  {buildName(b.buildId)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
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
      {olderBuild && (
        <p className="flex items-center gap-2 border-b bg-warning-soft px-3 py-1.5 text-xs" role="status" data-testid="preview-older-build">
          {t("preview.olderBuild", { id: info.buildId ?? "", latest: latest ?? "" })}
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => onBuildChange(undefined)}>
            {t("preview.showLatest")}
          </Button>
        </p>
      )}
      {!olderBuild && info.newerBuildInProgress && (
        <p className="flex items-center gap-1.5 border-b bg-info-soft px-3 py-1.5 text-xs text-accent-foreground" role="status">
          <Loader2 className="size-3 animate-spin" aria-hidden />
          {t("preview.newerBuilding")}
        </p>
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

