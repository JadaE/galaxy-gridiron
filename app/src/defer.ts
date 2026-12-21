import * as RN from 'react-native';

/**
 * Defer CPU-heavy work (e.g. playoff enumeration / Monte Carlo) until after active
 * navigation transitions and gestures finish, returning a cancel function for unmount/re-render.
 */
export function scheduleDeferred(fn: () => void): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let handle: { cancel?: () => void } | null = null;

  const kick = () => {
    if (cancelled) return;
    timer = setTimeout(() => {
      timer = null;
      if (!cancelled) fn();
    }, 0);
  };

  const im = (RN as any).InteractionManager;
  if (im && typeof im.runAfterInteractions === 'function') {
    handle = im.runAfterInteractions(kick);
  } else {
    kick();
  }

  return () => {
    cancelled = true;
    if (handle?.cancel) handle.cancel();
    if (timer != null) clearTimeout(timer);
  };
}
