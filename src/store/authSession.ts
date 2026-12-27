import type {
  AuthChangeEvent,
  Session,
  SupabaseClient,
} from '@supabase/supabase-js';
import { getSupabase } from '../lib/supabase';
import { onRecoverySignal } from '../lib/recoverySignals';
import { isInvalidAuthSessionError } from '../utils/authSessionError';
import { clearCheckoutSignIn } from '../checkout/checkout';
import { track } from '../services/analytics';
import { isEmailLinkSignIn } from '../utils/emailLinkSignIn';
import { authStorageKey } from '../lib/storedAuthUser';
import { waitForStoredAuthUser } from '../lib/storedAuthWait';
import {
  authSavesSession,
  readSignedInStoredUserId,
} from '../lib/staleAuthAnswers';

// Read when the module loads, before supabase-js clears the tokens from the URL
const OPENED_FROM_EMAIL_LINK =
  typeof window !== 'undefined' && isEmailLinkSignIn(window.location.hash);

export interface AuthSessionHandlers {
  setSession: (session: Session | null) => void;
  hydrate: (userId: string) => Promise<void>;
  clearAccount: () => void;
  onForcedSignOut: () => void;
  onSettled: () => void;
  // A new value after each sign-in and sign-out made outside this start-up
  signInStamp?: () => unknown;
  // The User the tab shows now
  userId?: () => string | null;
  // Storage named the shown User only after the wait ended, so their reads so far did not use their session
  onLateStoredUser?: (userId: string) => void;
  // A saved session that cannot be refreshed with no connection: the User is not signed out, only without a fresh token
  onOfflineSession?: (userId: string) => void;
  // Set while the app could not connect. The retry answers false when the client still cannot load; null once connected.
  onConnectionFailed?: (retry: (() => Promise<boolean>) | null) => void;
}

export interface AuthSessionEnv {
  storedUserId: () => string | null;
  waitForStoredUser?: typeof waitForStoredAuthUser;
  // True when auth-js keeps the session in this tab's memory
  keepsOwnSession?: () => boolean;
  // Calls back each time the client may load, or the server may answer, now
  onRetrySignal?: (fn: () => void) => () => void;
}

// A refresh that cannot reach the server retries for about 30 seconds: the saved Tickets must not wait that long. A late answer still arrives as an auth event.
export const SESSION_WAIT_MS = 3000;

const realEnv: AuthSessionEnv = {
  storedUserId: () => readSignedInStoredUserId(),
  waitForStoredUser: waitForStoredAuthUser,
  keepsOwnSession: () => typeof window !== 'undefined' && !authSavesSession(),
  onRetrySignal: onRecoverySignal,
};

// Restores the saved session, confirms it with the server and signs out locally when the server rejects it.
export function startAuthSession(
  handlers: AuthSessionHandlers,
  loadClient: () => Promise<SupabaseClient> = getSupabase,
  openedFromEmailLink: boolean = OPENED_FROM_EMAIL_LINK,
  env: AuthSessionEnv = realEnv,
): () => void {
  let active = true;
  let startupDone = false;
  let unsubscribe: (() => void) | null = null;
  let client: SupabaseClient | null = null;
  let failed = false;
  let stopRetrySignals: (() => void) | null = null;
  let attempt: Promise<boolean> | null = null;

  let stopDropWatch: (() => void) | null = null;
  // The User whose session this tab's storage may still hold after SIGNED_OUT
  let endedId: string | null = null;

  const unwatchDrop = () => {
    stopDropWatch?.();
    stopDropWatch = null;
  };

  // True while another User's sign-in waits for storage, which may drop the earlier session first
  let signInWaits = false;

  // Read first: keepsOwnSession() can write to storage before the client is made. With blocked storage, nothing saved says nothing.
  const sessionDropped = () =>
    !signInWaits && !env.storedUserId() && !(env.keepsOwnSession?.() ?? false);

  // While a saved session waits for a connection, another tab can remove it with no auth event here
  const watchDrop = () => {
    if (stopDropWatch || typeof window === 'undefined') return;
    const sessionKey = authStorageKey(
      (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '',
    );
    const onStorage = ({ key }: StorageEvent) => {
      // A null key: everything was cleared. A write made in answer to another key can bounce between tabs for ever.
      if ((key !== null && key !== sessionKey) || !sessionDropped()) return;
      unwatchDrop();
      if (client) return onAuthEvent(null);
      // Without a client, the retry stays on offer
      handlers.setSession(null);
      handlers.clearAccount();
    };
    window.addEventListener('storage', onStorage);
    stopDropWatch = () => window.removeEventListener('storage', onStorage);
  };

  const connected = () => {
    if (!failed) return;
    unwatchDrop();
    failed = false;
    stopRetrySignals?.();
    stopRetrySignals = null;
    handlers.onConnectionFailed?.(null);
  };

  const disconnected = () => {
    failed = true;
    stopRetrySignals ??= env.onRetrySignal?.(() => void retry()) ?? null;
    handlers.onConnectionFailed?.(retry);
  };

  // A saved session with no verdict from the server waits for a connection
  const keepOffline = (userId: string) => {
    handlers.setSession(null);
    handlers.onOfflineSession?.(userId);
    disconnected();
    watchDrop();
  };

  const readLater = async (loaded: SupabaseClient) => {
    const { data, error } = await loaded.auth.getSession();
    if (!active) return;
    if (!data.session) {
      if (!error && sessionDropped()) onAuthEvent(null);
      return;
    }
    handlers.setSession(data.session);
    connected();
    void handlers.hydrate(data.session.user.id);
  };

  let cancelWait: (() => void) | null = null;
  let awaitedId: string | null = null;

  const applyEvent = (session: Session | null) => {
    handlers.setSession(session);
    connected();
    if (session?.user) {
      void handlers.hydrate(session.user.id);
    } else {
      handlers.clearAccount();
    }
    handlers.onSettled();
  };

  // A new User is published only once storage holds their session, so no read of theirs starts with the earlier token
  const onAuthEvent = (session: Session | null) => {
    const nextId = session?.user?.id;
    // The latest event wins over one that still waits, but one of the shown User keeps the watch for their late storage
    if (!nextId || nextId !== awaitedId || nextId !== handlers.userId?.()) {
      cancelWait?.();
      cancelWait = null;
      signInWaits = false;
    }
    if (nextId && nextId !== handlers.userId?.()) {
      const stamp = handlers.signInStamp?.();
      awaitedId = nextId;
      cancelWait =
        env.waitForStoredUser?.(
          nextId,
          () => {
            signInWaits = false;
            // A sign-in or sign-out made meanwhile without an event is newer
            if (handlers.signInStamp?.() === stamp) applyEvent(session);
          },
          () => {
            if (handlers.userId?.() === nextId)
              handlers.onLateStoredUser?.(nextId);
          },
        ) ?? null;
      if (cancelWait) {
        signInWaits = true;
        return;
      }
    }
    applyEvent(session);
  };

  // With the session in memory, another tab's auth message carries that tab's session and changes nothing in this client
  const followOwnSession = async (
    loaded: SupabaseClient,
    event: AuthChangeEvent,
  ) => {
    const stamp = handlers.signInStamp?.();
    const shownBefore = handlers.userId?.();
    const { data, error } = await loaded.auth.getSession();
    if (!active) return;
    // The stamp changes on a sign-in and on a sign-out made during the read
    const changed = handlers.signInStamp?.() !== stamp;
    // A newer sign-in: the event is out of date
    if (changed && handlers.userId?.()) return;
    // A session still held after a sign-out means another tab signed out: end it here too, which sends SIGNED_OUT again
    if (event === 'SIGNED_OUT' && (data.session || error)) {
      // Another User's session is a newer sign-in that the tab does not show yet
      const newer =
        changed && data.session && data.session.user.id !== shownBefore;
      if (!newer) await loaded.auth.signOut({ scope: 'local' });
      return;
    }
    // A failed refresh is not a sign-out, and a session read across a sign-out must not come back
    if (!error && !changed) onAuthEvent(data.session);
  };

  const start = () => {
    startupDone = false;
    const signInAtStart = handlers.signInStamp?.();
    return loadClient()
      .then(async (loaded) => {
        if (!active) return;
        client = loaded;
        const keepsOwnSession = env.keepsOwnSession?.() ?? false;
        const {
          data: { subscription },
        } = loaded.auth.onAuthStateChange((event, nextSession) => {
          // auth-js emits INITIAL_SESSION and SIGNED_IN while it restores the session; the start-up path owns that session so authLoading waits for the server check.
          if (!active || !startupDone) return;
          if (!keepsOwnSession) {
            if (event === 'SIGNED_OUT') endedId = env.storedUserId();
            else if (nextSession) endedId = null;
            // auth-js also sends this when its refresh fails; it removes the saved session when the session has ended
            const savedId =
              event === 'INITIAL_SESSION' && !nextSession
                ? env.storedUserId()
                : null;
            if (!savedId || savedId === endedId) {
              return onAuthEvent(nextSession ?? null);
            }
            if (savedId !== handlers.userId?.()) keepOffline(savedId);
            return;
          }
          // Outside the callback: an auth call inside it can wait on the auth-js lock
          setTimeout(() => {
            void followOwnSession(loaded, event).catch(() => undefined);
          }, 0);
        });
        unsubscribe = () => subscription.unsubscribe();

        // One limit for all session reads of a start-up. Null when it ran out.
        let waitLeft = SESSION_WAIT_MS;
        const readSession = async () => {
          const read = loaded.auth.getSession();
          const startedAt = Date.now();
          let waitTimer: ReturnType<typeof setTimeout> | undefined;
          // Whatever navigator.onLine says: a weak signal or a captive portal also stalls the refresh
          return Promise.race([
            read,
            new Promise<null>((resolve) => {
              waitTimer = setTimeout(() => {
                waitLeft = 0;
                resolve(null);
              }, waitLeft);
            }),
          ]).finally(() => {
            clearTimeout(waitTimer);
            waitLeft = Math.max(0, waitLeft - (Date.now() - startedAt));
          });
        };

        // Events are ignored until start-up ends, so another tab may have changed the User meanwhile
        const storedUserIsNot = async (userId: string | null) => {
          const storedId = env.storedUserId();
          if (storedId) return storedId !== userId;
          // auth-js is stalled: settle now, and the later auth event applies
          if (waitLeft === 0) return false;
          // Also null with blocked storage, where only the client holds the session
          const result = await readSession();
          return (
            result !== null && (result.data.session?.user.id ?? null) !== userId
          );
        };

        let signInAtRead = signInAtStart;
        let shownId: string | null | undefined;
        // A rejected session that stays saved must not be taken again
        let rejectedId: string | undefined;
        // One more pass for each User change during start-up
        for (;;) {
          const result = await readSession();
          if (!active) return;
          // A sign-in or sign-out during the read is newer than its answer. auth-js holds its events back while it starts, so no event tells this.
          if (handlers.signInStamp?.() !== signInAtRead) {
            connected();
            shownId = handlers.userId?.();
            if (shownId === undefined || !(await storedUserIsNot(shownId)))
              break;
            if (!active) return;
            signInAtRead = handlers.signInStamp?.();
            continue;
          }
          const session = result?.data.session ?? null;
          // No session and no verdict from the server: a saved session may wait for a connection
          const noVerdict =
            !session &&
            (result === null ||
              (result.error != null &&
                !isInvalidAuthSessionError(result.error)));
          const storedUserId = noVerdict ? env.storedUserId() : null;
          if (storedUserId) {
            startupDone = true;
            keepOffline(storedUserId);
            handlers.onSettled();
            return;
          }
          const readId = session?.user?.id ?? null;
          if (readId === shownId || (readId && readId === rejectedId)) break;
          shownId = readId;
          handlers.setSession(session);
          connected();
          if (session?.user) {
            if (openedFromEmailLink && signInAtRead === signInAtStart)
              track('login_completed', { method: 'email_link' });
            const [, userCheck] = await Promise.all([
              handlers.hydrate(session.user.id),
              // A failed check (offline) keeps the session; only an invalid-session error signs out
              loaded.auth.getUser().catch(() => null),
            ]);
            if (!active) return;
            // The verdict is about the session read above, so it must not end another User's. Nothing saved is no other User: auth-js removes a rejected session itself.
            const savedId = env.storedUserId();
            if (
              userCheck &&
              isInvalidAuthSessionError(userCheck.error) &&
              (savedId === null || savedId === readId)
            ) {
              clearCheckoutSignIn();
              // Local sign-out only clears storage; app state is reset right below either way
              await loaded.auth.signOut({ scope: 'local' }).catch(() => null);
              if (!active) return;
              handlers.setSession(null);
              handlers.clearAccount();
              handlers.onForcedSignOut();
              rejectedId = session.user.id;
              shownId = null;
            }
          } else {
            handlers.clearAccount();
          }
          if (!(await storedUserIsNot(shownId))) break;
          if (!active) return;
          signInAtRead = handlers.signInStamp?.();
        }
        if (active) {
          startupDone = true;
          handlers.onSettled();
        }
      })
      .catch(() => {
        if (!active) return;
        // Without the supabase-js chunk there is no verdict from the server, so a saved session stays, as after a stalled refresh
        const storedUserId = client ? null : env.storedUserId();
        if (storedUserId) handlers.onOfflineSession?.(storedUserId);
        if (!client) disconnected();
        if (storedUserId) watchDrop();
        // A failed startup settles so the app never hangs on the loader
        startupDone = true;
        handlers.onSettled();
      });
  };

  // One attempt at a time, and never a second subscription: start() runs again only while no client loaded
  const run = (task: () => Promise<void>) =>
    (attempt ??= task()
      .catch(() => undefined)
      .then(() => client !== null)
      .finally(() => {
        attempt = null;
      }));

  function retry(): Promise<boolean> {
    if (!active || !failed) return Promise.resolve(true);
    const loaded = client;
    return run(loaded ? () => readLater(loaded) : start);
  }

  void run(start);

  return () => {
    active = false;
    cancelWait?.();
    stopRetrySignals?.();
    unwatchDrop();
    unsubscribe?.();
  };
}
