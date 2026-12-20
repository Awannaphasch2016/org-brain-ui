import type { PlaygroundModelRef } from "./playground";

/**
 * A model reference from GET /web/playground/catalog, made safe to show as text.
 * Org Brain sends { id, reasoning } or null; an older or unexpected shape (a bare
 * string, a number, an object without an id) must never reach React as a child,
 * which crashes the whole page (org-brain-ui #209, 20 Dec 2026).
 */
export function modelRef(value: unknown): PlaygroundModelRef | null {
  if (value == null || value === "") return null;
  if (typeof value === "string" || typeof value === "number") return { id: String(value) };
  if (typeof value !== "object") return null;
  const { id, reasoning } = value as { id?: unknown; reasoning?: unknown };
  if (typeof id !== "string" && typeof id !== "number") return null;
  return typeof reasoning === "string" || typeof reasoning === "number" ? { id: String(id), reasoning: String(reasoning) } : { id: String(id) };
}
