export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
export const UPDATE_CHECK_MIN_GAP_MS = 5 * 60 * 1000;

export interface UpdateCheckerDeps {
  check: () => void;
  now?: () => number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
}

// Asks for a new worker at most once per gap, however many triggers fire.
export function createUpdateChecker(deps: UpdateCheckerDeps) {
  const now = deps.now ?? Date.now;
  const setTimer = deps.setInterval ?? ((fn, ms) => setInterval(fn, ms));
  const clearTimer =
    deps.clearInterval ??
    ((id) => clearInterval(id as ReturnType<typeof setInterval>));
  let last = Number.NEGATIVE_INFINITY;
  let timer: unknown;

  const request = (): boolean => {
    const t = now();
    if (t - last < UPDATE_CHECK_MIN_GAP_MS) return false;
    last = t;
    deps.check();
    return true;
  };

  return {
    request,
    // register() already checks at start-up, so this only counts that check and starts the hourly one
    start() {
      last = now();
      timer ??= setTimer(request, UPDATE_CHECK_INTERVAL_MS);
    },
    stop() {
      if (timer !== undefined) clearTimer(timer);
      timer = undefined;
    },
  };
}
