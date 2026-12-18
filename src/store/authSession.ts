import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { getSupabase } from '../lib/supabase';
import { isInvalidAuthSessionError } from '../utils/authSessionError';
import { clearCheckoutSignIn } from '../checkout/checkout';
import { track } from '../services/analytics';
import { isEmailLinkSignIn } from '../utils/emailLinkSignIn';

// Read when the module loads, before supabase-js clears the tokens from the URL
const OPENED_FROM_EMAIL_LINK =
  typeof window !== 'undefined' && isEmailLinkSignIn(window.location.hash);

export interface AuthSessionHandlers {
  setSession: (session: Session | null) => void;
  hydrate: (userId: string) => Promise<void>;
  clearAccount: () => void;
  onForcedSignOut: () => void;
  onSettled: () => void;
}

// Restores the saved session, confirms it with the server and signs out locally when the server rejects it.
export function startAuthSession(
  handlers: AuthSessionHandlers,
  loadClient: () => Promise<SupabaseClient> = getSupabase,
  openedFromEmailLink: boolean = OPENED_FROM_EMAIL_LINK,
): () => void {
  let active = true;
  let startupDone = false;
  let unsubscribe: (() => void) | null = null;

  void loadClient()
    .then(async (client) => {
      if (!active) return;
      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((_event, nextSession) => {
        // auth-js emits INITIAL_SESSION and SIGNED_IN while it restores the session; the start-up path owns that session so authLoading waits for the server check.
        if (!active || !startupDone) return;
        handlers.setSession(nextSession ?? null);
        if (nextSession?.user) {
          void handlers.hydrate(nextSession.user.id);
        } else {
          handlers.clearAccount();
        }
        handlers.onSettled();
      });
      unsubscribe = () => subscription.unsubscribe();

      const { data } = await client.auth.getSession();
      if (!active) return;
      const initialSession = data.session ?? null;
      handlers.setSession(initialSession);
      if (initialSession?.user) {
        if (openedFromEmailLink)
          track('login_completed', { method: 'email_link' });
        const [, userCheck] = await Promise.all([
          handlers.hydrate(initialSession.user.id),
          // A failed check (offline) keeps the session; only an invalid-session error signs out
          client.auth.getUser().catch(() => null),
        ]);
        if (!active) return;
        if (userCheck && isInvalidAuthSessionError(userCheck.error)) {
          clearCheckoutSignIn();
          // Local sign-out only clears storage; app state is reset right below either way
          await client.auth.signOut({ scope: 'local' }).catch(() => null);
          if (!active) return;
          handlers.setSession(null);
          handlers.clearAccount();
          handlers.onForcedSignOut();
        }
      } else {
        handlers.clearAccount();
      }
      if (active) {
        startupDone = true;
        handlers.onSettled();
      }
    })
    .catch(() => {
      // A failed startup settles signed out so the app never hangs on the loader
      if (active) {
        startupDone = true;
        handlers.onSettled();
      }
    });

  return () => {
    active = false;
    unsubscribe?.();
  };
}
