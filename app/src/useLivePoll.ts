import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';

export type AppStateLike = {
  currentState?: AppStateStatus;
  addEventListener: (type: 'change', listener: (state: AppStateStatus) => void) => { remove: () => void };
};

export type PollerHandle = { stop: () => void };

export type LivePollerOpts = {
  fn: () => void | Promise<void>;
  ms: number;
  immediate?: boolean;
  appState?: AppStateLike;
  setIntervalFn?: (cb: () => void, ms: number) => any;
  clearIntervalFn?: (id: any) => void;
};

/**
 * Pure AppState-aware polling controller (tested directly under tsx).
 * Pauses when AppState is not 'active', resumes with an immediate tick on return to 'active',
 * skips overlapping ticks while an async tick is still in flight, and cleans up on stop().
 */
export function createLivePoller(opts: LivePollerOpts): PollerHandle {
  const {
    fn,
    ms,
    immediate = false,
    appState = AppState as unknown as AppStateLike,
    setIntervalFn = setInterval,
    clearIntervalFn = clearInterval,
  } = opts;
  if (!(ms > 0)) return { stop: () => {} };

  let stopped = false;
  let inFlight = false;
  let timer: any = null;
  let active = !appState.currentState || appState.currentState === 'active';

  const run = () => {
    if (stopped || !active || inFlight) return;
    inFlight = true;
    try {
      Promise.resolve(fn())
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    } catch {
      inFlight = false;
    }
  };

  const startTimer = () => {
    if (timer != null || stopped) return;
    timer = setIntervalFn(run, ms);
  };

  const stopTimer = () => {
    if (timer == null) return;
    clearIntervalFn(timer);
    timer = null;
  };

  if (active) {
    if (immediate) run();
    startTimer();
  }

  const sub = appState.addEventListener('change', next => {
    if (stopped) return;
    const isNowActive = next === 'active';
    if (isNowActive && !active) {
      active = true;
      run();
      startTimer();
    } else if (!isNowActive && active) {
      active = false;
      stopTimer();
    }
  });

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      stopTimer();
      sub?.remove?.();
    },
  };
}

/**
 * Shared AppState-aware polling hook.
 * Pauses when the app is backgrounded, resumes cleanly on 'active', prevents overlapping async ticks,
 * and cleans up on unmount or when disabled.
 */
export function useLivePoll(
  fn: () => void | Promise<void>,
  ms: number,
  enabled: boolean,
  opts?: { immediate?: boolean },
) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const immediate = !!opts?.immediate;

  useEffect(() => {
    if (!enabled || !(ms > 0)) return;
    const poller = createLivePoller({
      fn: () => fnRef.current(),
      ms,
      immediate,
    });
    return () => poller.stop();
  }, [enabled, ms, immediate]);
}
