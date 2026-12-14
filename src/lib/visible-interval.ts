/**
 * Runs `fn` every `ms` milliseconds, but only while the page is visible (#134).
 *
 * A hidden tab makes no calls: every call to Org Brain is a paid Vercel function
 * run, whether or not anyone is looking (org-brain #566). When the tab becomes
 * visible again, `fn` runs once at once, then on the timer as before.
 *
 * Returns a function that stops it.
 */
export function everyWhileVisible(fn: () => void, ms: number): () => void {
  if (typeof document === "undefined") {
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }
  let timer: ReturnType<typeof setInterval> | null = null;
  const start = () => {
    if (timer === null) timer = setInterval(fn, ms);
  };
  const stop = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      fn();
      start();
    } else {
      stop();
    }
  };
  if (document.visibilityState === "visible") start();
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    stop();
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
