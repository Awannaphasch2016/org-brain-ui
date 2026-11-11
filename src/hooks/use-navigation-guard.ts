"use client";

import { useCallback, useEffect, useRef } from "react";

type GuardState = { __wwpGuard?: boolean } | null;

function sentinelOnTop() {
  return Boolean((window.history.state as GuardState)?.__wwpGuard);
}

/** Removes the guard's sentinel history entry and resolves once the browser has popped it. */
function popSentinel(): Promise<void> {
  if (!sentinelOnTop()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.removeEventListener("popstate", done);
      resolve();
    };
    window.addEventListener("popstate", done);
    window.history.back();
  });
}

/**
 * Warns before leaving with unsaved/uncommitted changes: browser unload,
 * in-app link clicks and browser Back/Forward.
 *
 * Returns `release()`: call (and await) it before navigating away
 * programmatically after the changes were committed.
 */
export function useNavigationGuard(active: boolean, message: string) {
  const released = useRef(false);

  useEffect(() => {
    if (!active) return;
    released.current = false;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!window.confirm(message)) {
        e.preventDefault();
        e.stopPropagation();
      } else {
        released.current = true;
      }
    };
    // Back/Forward: push a sentinel entry so leaving via Back can be confirmed.
    window.history.pushState({ ...(window.history.state ?? {}), __wwpGuard: true }, "", window.location.href);
    const onPop = () => {
      if (released.current) return;
      if (window.confirm(message)) {
        released.current = true;
        window.history.back();
      } else {
        window.history.pushState({ ...(window.history.state ?? {}), __wwpGuard: true }, "", window.location.href);
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      // Saved or discarded while staying on the page: drop the sentinel entry.
      if (!released.current) {
        released.current = true;
        void popSentinel();
      }
    };
  }, [active, message]);

  return useCallback(async () => {
    if (released.current) return;
    released.current = true;
    await popSentinel();
  }, []);
}
