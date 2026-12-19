// One owner of the online or offline state. Pages read it with useOnline (src/hooks/useConnectivity.ts); the services layer reports network failures to it.
export interface ConnectivitySnapshot {
  online: boolean;
  // True for 3 seconds after a reconnect, for the "Back online" banner.
  backOnline: boolean;
}

export interface ConnectivityDeps {
  browserOnline: () => boolean;
  // Resolves true when the app's own health route answers at all, even with an error status. Never rejects.
  probe: () => Promise<boolean>;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
}

export const RETRY_DELAYS_MS = [5000, 15000, 30000];
export const BACK_ONLINE_MS = 3000;

export function createConnectivity(deps: ConnectivityDeps) {
  let snapshot: ConnectivitySnapshot = {
    online: deps.browserOnline(),
    backOnline: false,
  };
  let failureCount = 0;
  let retryTimer: unknown = null;
  let backTimer: unknown = null;
  let retryIndex = 0;
  let checking = false;
  const listeners = new Set<() => void>();
  const reconnectListeners = new Set<() => void>();

  const emit = (next: ConnectivitySnapshot) => {
    snapshot = next;
    listeners.forEach((fn) => fn());
  };

  const clearRetry = () => {
    if (retryTimer !== null) deps.clearTimer(retryTimer);
    retryTimer = null;
  };

  const scheduleRetry = () => {
    clearRetry();
    const delay =
      RETRY_DELAYS_MS[Math.min(retryIndex, RETRY_DELAYS_MS.length - 1)];
    retryIndex += 1;
    retryTimer = deps.setTimer(() => {
      retryTimer = null;
      void recheck();
    }, delay);
  };

  const goOffline = () => {
    if (backTimer !== null) deps.clearTimer(backTimer);
    backTimer = null;
    if (!snapshot.online && retryTimer !== null) return;
    if (snapshot.online || snapshot.backOnline) {
      emit({ online: false, backOnline: false });
    }
    retryIndex = 0;
    scheduleRetry();
  };

  const goOnline = () => {
    clearRetry();
    retryIndex = 0;
    if (snapshot.online) return;
    emit({ online: true, backOnline: true });
    backTimer = deps.setTimer(() => {
      backTimer = null;
      emit({ online: true, backOnline: false });
    }, BACK_ONLINE_MS);
    reconnectListeners.forEach((fn) => fn());
  };

  async function recheck(): Promise<void> {
    if (checking) return;
    checking = true;
    let reached = false;
    try {
      reached = await deps.probe();
    } finally {
      checking = false;
    }
    if (reached) goOnline();
    else if (!snapshot.online) scheduleRetry();
    else goOffline();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    onReconnect(fn: () => void) {
      reconnectListeners.add(fn);
      return () => {
        reconnectListeners.delete(fn);
      };
    },
    getFailureCount: () => failureCount,
    // Call on a thrown network error, never on an HTTP error status.
    reportNetworkFailure() {
      failureCount += 1;
      if (!snapshot.online) return;
      if (!deps.browserOnline()) {
        goOffline();
        return;
      }
      void recheck();
    },
    handleBrowserOffline: goOffline,
    handleBrowserOnline() {
      if (!snapshot.online) void recheck();
    },
    start() {
      if (!snapshot.online) goOffline();
    },
    stop() {
      clearRetry();
      if (backTimer !== null) deps.clearTimer(backTimer);
      backTimer = null;
    },
  };
}

export type Connectivity = ReturnType<typeof createConnectivity>;

// Longer than the Worker's own 5 s Supabase timeout, so a hung Supabase answers 503 (online) and not a timeout
const HEALTH_TIMEOUT_MS = 8000;

async function probeHealth(): Promise<boolean> {
  try {
    await fetch(`${import.meta.env.BASE_URL}api/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    return true;
  } catch {
    return false;
  }
}

export const connectivity: Connectivity = createConnectivity({
  browserOnline: () => typeof navigator === 'undefined' || navigator.onLine,
  probe: probeHealth,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
});

// Wrap a fetch so a thrown network error reaches the store; a response with any status passes through.
export function withConnectivityReport(
  doFetch: typeof fetch,
  target: Pick<Connectivity, 'reportNetworkFailure'> = connectivity,
): typeof fetch {
  return async (input, init) => {
    try {
      return await doFetch(input, init);
    } catch (error) {
      const aborted =
        error instanceof DOMException && error.name === 'AbortError';
      if (!aborted) target.reportNetworkFailure();
      throw error;
    }
  };
}

export const reportingFetch: typeof fetch = withConnectivityReport(
  (input, init) => fetch(input, init),
);

// The message a failed fetch leaves in a service error: Chrome, Safari and Firefox word it differently.
export function isNetworkErrorMessage(
  message: string | null | undefined,
): boolean {
  return /failed to fetch|load failed|networkerror|network error|network request failed/i.test(
    message ?? '',
  );
}
