/**
 * Defer CPU-heavy work (e.g. playoff enumeration / Monte Carlo) until the UI is idle, returning a
 * cancel function for unmount/re-render. Uses requestIdleCallback (available on React Native 0.88,
 * which removed InteractionManager, and on modern browsers) with a setTimeout(0) fallback.
 */
type IdleGlobal = {
  requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

export function scheduleDeferred(fn: () => void): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let idle: number | null = null;
  const g = globalThis as IdleGlobal;

  const run = () => {
    idle = null;
    timer = null;
    if (!cancelled) fn();
  };

  if (typeof g.requestIdleCallback === 'function') {
    // timeout keeps the work from waiting forever on a busy UI thread
    idle = g.requestIdleCallback(run, { timeout: 250 });
  } else {
    timer = setTimeout(run, 0);
  }

  return () => {
    cancelled = true;
    if (idle != null && typeof g.cancelIdleCallback === 'function') g.cancelIdleCallback(idle);
    idle = null;
    if (timer != null) clearTimeout(timer);
    timer = null;
  };
}
