/**
 * Typed postMessage contract between WeWebPlus (host) and the isolated
 * preview iframe. Both sides validate origin, source window and message type;
 * anything else is ignored.
 */
import type { ComponentRef } from "@/domain/types";

export const HOST_SOURCE = "wewebplus-host";
export const PREVIEW_SOURCE = "wewebplus-preview";

export type HostToPreview =
  | { source: typeof HOST_SOURCE; type: "configure"; selectable: boolean }
  | { source: typeof HOST_SOURCE; type: "navigate"; screenId: string }
  | { source: typeof HOST_SOURCE; type: "highlight"; componentIds: string[] }
  | { source: typeof HOST_SOURCE; type: "flash"; componentId: string };

export type PreviewToHost =
  | { source: typeof PREVIEW_SOURCE; type: "ready"; screenId: string; path: string }
  | { source: typeof PREVIEW_SOURCE; type: "navigated"; screenId: string; path: string }
  | { source: typeof PREVIEW_SOURCE; type: "selection"; components: ComponentRef[] };

/** Host message without the fixed source tag (distributive over the union). */
export type HostMessageBody = HostToPreview extends infer M ? (M extends HostToPreview ? Omit<M, "source"> : never) : never;

const PREVIEW_TYPES = new Set<PreviewToHost["type"]>(["ready", "navigated", "selection"]);

/** Returns the message when it is a valid preview message from the expected frame and origin. */
export function parsePreviewMessage(event: MessageEvent, frame: Window | null | undefined, expectedOrigin: string): PreviewToHost | null {
  if (!frame || event.source !== frame) return null;
  if (event.origin !== expectedOrigin) return null;
  const data = event.data as Partial<PreviewToHost> | null;
  if (!data || typeof data !== "object" || data.source !== PREVIEW_SOURCE || !data.type || !PREVIEW_TYPES.has(data.type)) return null;
  if (data.type === "selection") {
    const comps = (data as { components?: unknown }).components;
    if (!Array.isArray(comps) || comps.length > 50) return null;
    const ok = comps.every(
      (c) => c && typeof c.componentId === "string" && typeof c.screenId === "string" && typeof c.label === "string" && typeof c.componentType === "string",
    );
    if (!ok) return null;
  } else if (typeof (data as { screenId?: unknown }).screenId !== "string") return null;
  return data as PreviewToHost;
}
