import { buildLoginRedirectUrl } from '../utils/authStatus';
import {
  createListingNavState,
  getGuestDetails,
  getListingOrigin,
  withOriginParam,
  type GuestDetails,
} from '../../shared/utils/navigation';
import {
  clearGuestHandoff,
  GUEST_HANDOFF_PARAM,
  pruneExpiredGuestHandoff,
  readGuestHandoff,
  saveGuestHandoff,
} from './guestHandoff';
import {
  hiddenDetails,
  readDeviceUser,
  stampDetails,
  visibleDetails,
  withHidden,
} from './checkoutOwner';
import {
  markOAuthSignInStarted,
  takeOAuthSignInStarted,
  type OAuthLoginMethod,
} from './oauthSignInMarker';
import {
  dropAfterOtherSignOut,
  dropDetailsOnSignOut,
} from '../../shared/checkout/savedDetails';
import {
  clearSignInReturn,
  getSessionKey,
  getSignInBackPath,
  isSignInRevisit,
  markSignInReturn,
  readSignInReturn,
  type SignInReturn,
} from './signInReturn';

export { getSessionKey };
export type { GuestDetails, OAuthLoginMethod, SignInReturn };

// Where the Checkout is stored; a port left out uses the real storage or clock, tests pass fakes
export interface CheckoutPorts {
  local?: Storage | null;
  session?: Storage | null;
  now?: number;
  nonce?: string;
}

export interface CheckoutLocation {
  state?: unknown;
  pathname?: string;
  search?: string;
}

export interface SignInStart {
  to: string;
  state: { from: string };
}

export interface CheckoutResume {
  to: string;
  state: unknown;
}

export type SignInArrival =
  | { kind: 'back'; to: string }
  | { kind: 'forward'; signedInWith: OAuthLoginMethod | null };

// The history entry first; a handoff code in the URL is the fallback
export function readCheckout(
  location: CheckoutLocation,
  ports: CheckoutPorts = {},
): GuestDetails {
  const fromState = getGuestDetails(location.state);
  if (Object.keys(fromState).length > 0) return fromState;
  const nonce = new URLSearchParams(location.search ?? '').get(
    GUEST_HANDOFF_PARAM,
  );
  return readGuestHandoff(
    location.pathname ?? '',
    nonce,
    ports.local,
    ports.now,
  );
}

// Keeps the Guest's entries when moving between steps; an empty contact is dropped
export function updateCheckout(
  guest: GuestDetails,
  contact: string,
): GuestDetails {
  return { ...guest, contact: contact.trim() || undefined };
}

export function beginSignIn(returnUrl: string): SignInStart {
  return {
    to: buildLoginRedirectUrl(returnUrl),
    state: { from: returnUrl },
  };
}

// The Review and Pay steps also save a handoff copy, because the email link opens a new tab
export function beginSignInWithHandoff(
  location: { pathname: string; search: string; state?: unknown },
  guest: GuestDetails,
  ports: CheckoutPorts = {},
): SignInStart {
  const nonce = saveGuestHandoff(
    location.pathname,
    guest,
    ports.local,
    ports.now,
    ports.nonce,
  );
  const params = new URLSearchParams(location.search);
  if (nonce) params.set(GUEST_HANDOFF_PARAM, nonce);
  return beginSignIn(
    withOriginParam(
      `${location.pathname}?${params.toString()}`,
      getListingOrigin(location.state, location.search),
    ),
  );
}

// Login opens on top of this step, so its own history entry must hold the details for a Guest who goes Back without signing in
export function saveCheckoutInHistory(
  location: Required<CheckoutLocation>,
  guest: GuestDetails,
): CheckoutResume {
  const params = new URLSearchParams(location.search);
  params.delete(GUEST_HANDOFF_PARAM);
  const query = params.toString();
  return {
    to: `${location.pathname}${query ? `?${query}` : ''}`,
    state: createListingNavState(
      getListingOrigin(location.state, location.search),
      guest,
    ),
  };
}

// After sign-in the Review or Pay URL may carry a handoff code: drop it, clear the copy, keep the details with the history entry
export function resumeCheckout(
  location: Required<CheckoutLocation>,
  guest: GuestDetails,
  ports: CheckoutPorts = {},
): CheckoutResume | null {
  const params = new URLSearchParams(location.search);
  if (!params.get(GUEST_HANDOFF_PARAM)) return null;
  clearGuestHandoff(ports.local);
  params.delete(GUEST_HANDOFF_PARAM);
  const query = params.toString();
  return {
    to: `${location.pathname}${query ? `?${query}` : ''}`,
    state:
      Object.keys(guest).length > 0
        ? createListingNavState(
            getListingOrigin(location.state, location.search),
            guest,
          )
        : location.state,
  };
}

export function readEarlierSignIn(
  ports: CheckoutPorts = {},
): SignInReturn | null {
  return readSignInReturn(ports.session, ports.now);
}

// The Login screen's decision once a user is signed in
export function resumeAfterSignIn(
  input: {
    redirectPath: string | null;
    sessionKey: string | null;
    earlierReturn: SignInReturn | null;
  },
  ports: CheckoutPorts = {},
): SignInArrival {
  const { redirectPath, sessionKey, earlierReturn } = input;
  if (
    redirectPath &&
    isSignInRevisit(earlierReturn, redirectPath, sessionKey)
  ) {
    return { kind: 'back', to: getSignInBackPath(redirectPath) };
  }
  if (redirectPath && sessionKey) {
    markSignInReturn({ redirectPath, sessionKey }, ports.session, ports.now);
  }
  return {
    kind: 'forward',
    signedInWith: takeOAuthSignInStarted(ports.session, ports.now),
  };
}

export function beginOAuthSignIn(
  method: OAuthLoginMethod,
  ports: CheckoutPorts = {},
): void {
  markOAuthSignInStarted(method, ports.session, ports.now);
}

// Sign-out clears the Guest's saved details; a Guest who only changes their User keeps them. Call the result after sign-out.
export function holdCheckout(
  redirectPath: string | null,
  ports: CheckoutPorts = {},
): () => void {
  const [pathname, query] = (redirectPath ?? '').split('?');
  const nonce = new URLSearchParams(query).get(GUEST_HANDOFF_PARAM);
  const held = readGuestHandoff(pathname, nonce, ports.local, ports.now);
  const leaver = readDeviceUser(ports.local);
  // Only what the leaving User may see goes on as visible
  const { name, contact, note } = visibleDetails(held, leaver, ports.local);
  // Another owner's hidden details travel on as they are, for that owner only
  const hidden = hiddenDetails(held);
  const unseen = hidden?.ownerId === leaver ? undefined : hidden;
  return () => {
    if (!nonce) return;
    // Without the leaving User's ownerId, so their other account can read what they could see
    const visitor = { ownerId: null, confirmed: false };
    const guest = stampDetails({ name, contact, note }, visitor, ports.local);
    saveGuestHandoff(
      pathname,
      unseen ? withHidden(guest, unseen) : guest,
      ports.local,
      ports.now,
      nonce,
    );
  };
}

// A sign-out that the User chose. A session that ends by itself keeps the details for its owner.
export function dropCheckoutOnSignOut(ports: CheckoutPorts = {}): void {
  clearCheckoutSignIn(ports);
  dropDetailsOnSignOut();
}

// The first check is for a tab that was closed or asleep at the sign-out
export function watchCheckoutSignOut(): () => void {
  dropAfterOtherSignOut();
  window.addEventListener('storage', dropAfterOtherSignOut);
  return () => window.removeEventListener('storage', dropAfterOtherSignOut);
}

// Sign-out or an invalid session: the next person on this device must not see the Guest's details
export function clearCheckoutSignIn(ports: CheckoutPorts = {}): void {
  clearGuestHandoff(ports.local);
  clearSignInReturn(ports.session);
}

export function pruneExpiredCheckout(ports: CheckoutPorts = {}): void {
  pruneExpiredGuestHandoff(ports.local, ports.now);
}
