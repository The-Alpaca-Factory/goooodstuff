import { beforeEach, describe, expect, it } from 'vitest';
import {
  beginOAuthSignIn,
  beginSignIn,
  beginSignInWithHandoff,
  clearCheckoutSignIn,
  pruneExpiredCheckout,
  readCheckout,
  readEarlierSignIn,
  resumeAfterSignIn,
  resumeCheckout,
  saveCheckoutInHistory,
  updateCheckout,
  type CheckoutPorts,
} from '../../../src/checkout/checkout';
import { createListingNavState } from '../../../shared/utils/navigation';
import { MemoryStorage } from '../fakes/memoryStorage';

const PAY = '/listings/yoga/pay';
const PAY_QUERY = 'date=2026-12-10&time=09%3A00&adults=2&youth=0';
const GUEST = { name: 'Nok', contact: '081-555-0199', note: 'Vegetarian' };
const NONCE = 'a'.repeat(32);
const T0 = 1_700_000_000_000;
const MIN = 60 * 1000;

let local: MemoryStorage;
let session: MemoryStorage;
let ports: CheckoutPorts;

beforeEach(() => {
  local = new MemoryStorage();
  session = new MemoryStorage();
  ports = { local, session, now: T0, nonce: NONCE };
});

function jwt(sessionId: string): string {
  const payload = btoa(JSON.stringify({ session_id: sessionId }));
  return `h.${payload.replace(/=+$/, '')}.s`;
}

describe('sign-in from Date or Review', () => {
  it('goes to login with the current URL as the redirect and as history state', () => {
    const url = '/listings/yoga/book?date=2026-12-10&adults=1';
    expect(beginSignIn(url)).toEqual({
      to: `/login?redirect=${encodeURIComponent(url)}`,
      state: { from: url },
    });
  });

  it('saves no handoff and reads no details from state on Date or Review', () => {
    beginSignIn('/listings/yoga/review?adults=1');
    expect(local.length).toBe(0);
    expect(session.length).toBe(0);
    expect(readCheckout({ state: { from: '/listings/yoga/review' } })).toEqual(
      {},
    );
  });

  it('reads the details Review passed in history state', () => {
    expect(
      readCheckout({ state: createListingNavState('/discover', GUEST) }),
    ).toEqual(GUEST);
  });
});

describe('sign-in from Pay', () => {
  const location = { pathname: PAY, search: `?${PAY_QUERY}` };

  it('saves a handoff and returns to Pay with its one-time code', () => {
    const start = beginSignInWithHandoff(location, GUEST, ports);
    const returnUrl = `${PAY}?${PAY_QUERY}&handoff=${NONCE}`;
    expect(start).toEqual({
      to: `/login?redirect=${encodeURIComponent(returnUrl)}`,
      state: { from: returnUrl },
    });
    expect(local.length).toBe(1);
  });

  it('the history entry under Login gives the details back without a code (#629)', () => {
    const entry = saveCheckoutInHistory(
      {
        pathname: PAY,
        search: `?${PAY_QUERY}&handoff=${NONCE}`,
        state: { from: '/bookings' },
      },
      GUEST,
    );
    expect(entry).toEqual({
      to: `${PAY}?${PAY_QUERY}`,
      state: createListingNavState('/bookings', GUEST),
    });
    expect(
      readCheckout(
        { pathname: PAY, search: `?${PAY_QUERY}`, state: entry.state },
        ports,
      ),
    ).toEqual(GUEST);
  });

  it('puts a Studio Schedule origin in the return URL, so it outlives the history state (#806)', () => {
    const start = beginSignInWithHandoff(
      { ...location, state: { from: '/studios/clay-house' } },
      {},
      ports,
    );
    const from = encodeURIComponent('/studios/clay-house');
    expect(start.state.from).toBe(`${PAY}?${PAY_QUERY}&from=${from}`);
  });

  it('adds no code and saves nothing when there are no details', () => {
    const start = beginSignInWithHandoff(location, {}, ports);
    expect(start.state.from).toBe(`${PAY}?${PAY_QUERY}`);
    expect(local.length).toBe(0);
  });

  it('keeps the sign-in return URL when there is no query at all', () => {
    const start = beginSignInWithHandoff(
      { pathname: PAY, search: '' },
      {},
      ports,
    );
    expect(start.state.from).toBe(`${PAY}?`);
  });

  it('password in the same tab: reads the handoff, then resume drops the code and clears it', () => {
    beginSignInWithHandoff(location, GUEST, ports);
    const back = { pathname: PAY, search: `?${PAY_QUERY}&handoff=${NONCE}` };
    const guest = readCheckout(back, ports);
    expect(guest).toEqual(GUEST);
    const resume = resumeCheckout({ ...back, state: null }, guest, ports);
    expect(resume).toEqual({
      to: `${PAY}?${PAY_QUERY}`,
      state: createListingNavState('/discover', GUEST),
    });
    expect(local.length).toBe(0);
    expect(readCheckout(back, ports)).toEqual({});
  });

  it('email link in a new tab: no history state, the handoff in localStorage is used', () => {
    beginSignInWithHandoff(location, GUEST, ports);
    const newTab = {
      pathname: PAY,
      search: `?${PAY_QUERY}&handoff=${NONCE}`,
      state: undefined,
    };
    expect(readCheckout(newTab, { ...ports, now: T0 + 59 * MIN })).toEqual(
      GUEST,
    );
  });

  it('history state wins over the handoff, and resume keeps the origin', () => {
    beginSignInWithHandoff(location, GUEST, ports);
    const state = createListingNavState('/bookings', { name: 'Mint' });
    const search = `?${PAY_QUERY}&handoff=${NONCE}`;
    expect(readCheckout({ pathname: PAY, search, state }, ports)).toEqual({
      name: 'Mint',
    });
    expect(
      resumeCheckout({ pathname: PAY, search, state }, { name: 'Mint' }, ports)
        ?.state,
    ).toEqual(createListingNavState('/bookings', { name: 'Mint' }));
  });

  it('resume keeps the existing history state when there are no details', () => {
    const state = { from: '/profile' };
    const resume = resumeCheckout(
      { pathname: PAY, search: `?${PAY_QUERY}&handoff=${NONCE}`, state },
      {},
      ports,
    );
    expect(resume?.state).toBe(state);
  });

  it('resume does nothing without a code in the URL', () => {
    local.setItem('goooodstuff_guest_handoff_v2', 'kept');
    expect(
      resumeCheckout(
        { pathname: PAY, search: `?${PAY_QUERY}`, state: null },
        GUEST,
        ports,
      ),
    ).toBeNull();
    expect(local.length).toBe(1);
  });

  it('ignores the handoff for a wrong code, a wrong path and an expired copy', () => {
    beginSignInWithHandoff(location, GUEST, ports);
    const search = `?${PAY_QUERY}&handoff=${NONCE}`;
    expect(
      readCheckout(
        { pathname: PAY, search: `?handoff=${'b'.repeat(32)}` },
        ports,
      ),
    ).toEqual({});
    expect(
      readCheckout({ pathname: '/listings/other/pay', search }, ports),
    ).toEqual({});
    expect(
      readCheckout({ pathname: PAY, search }, { ...ports, now: T0 + 61 * MIN }),
    ).toEqual({});
  });

  it('keeps the contact the Guest typed on Pay and drops an empty one', () => {
    expect(updateCheckout({ name: 'Nok', note: 'x' }, ' 0812345678 ')).toEqual({
      name: 'Nok',
      note: 'x',
      contact: '0812345678',
    });
    expect(updateCheckout(GUEST, '  ').contact).toBeUndefined();
  });

  it('still reads a handoff saved by the earlier code', () => {
    local.setItem(
      'goooodstuff_guest_handoff_v2',
      JSON.stringify({
        path: PAY,
        nonce: 'legacy',
        savedAt: T0 - MIN,
        guest: GUEST,
      }),
    );
    expect(
      readCheckout({ pathname: PAY, search: '?handoff=legacy' }, ports),
    ).toEqual(GUEST);
  });
});

describe('arriving at login while signed in', () => {
  const redirect = `${PAY}?${PAY_QUERY}&handoff=${NONCE}`;
  const backTo = `/listings/yoga/review?${PAY_QUERY}`;

  it('password: goes forward and records the return, not counted as Google', () => {
    expect(
      resumeAfterSignIn(
        { redirectPath: redirect, sessionKey: 's1', earlierReturn: null },
        ports,
      ),
    ).toEqual({ kind: 'forward', signedInWith: null });
    expect(readEarlierSignIn(ports)).toEqual({
      redirectPath: redirect,
      sessionKey: 's1',
    });
  });

  it('Google: counted once, within ten minutes of the start', () => {
    beginOAuthSignIn('google', ports);
    const input = {
      redirectPath: redirect,
      sessionKey: 's1',
      earlierReturn: null,
    };
    expect(resumeAfterSignIn(input, { ...ports, now: T0 + 9 * MIN })).toEqual({
      kind: 'forward',
      signedInWith: 'google',
    });
    expect(resumeAfterSignIn(input, { ...ports, now: T0 + 9 * MIN })).toEqual({
      kind: 'forward',
      signedInWith: null,
    });
  });

  it('Google: an old marker is cleared and not counted', () => {
    beginOAuthSignIn('google', ports);
    const input = { redirectPath: null, sessionKey: null, earlierReturn: null };
    expect(resumeAfterSignIn(input, { ...ports, now: T0 + 11 * MIN })).toEqual({
      kind: 'forward',
      signedInWith: null,
    });
    expect(session.length).toBe(0);
  });

  it('Back onto a login entry already passed in this session goes one step before Pay', () => {
    resumeAfterSignIn(
      { redirectPath: redirect, sessionKey: 's1', earlierReturn: null },
      ports,
    );
    const earlierReturn = readEarlierSignIn(ports);
    expect(
      resumeAfterSignIn(
        { redirectPath: redirect, sessionKey: 's1', earlierReturn },
        ports,
      ),
    ).toEqual({ kind: 'back', to: backTo });
  });

  it('Back from a Date or Review sign-in goes to discover', () => {
    const earlierReturn = {
      redirectPath: '/listings/yoga/book?a=1',
      sessionKey: 's1',
    };
    expect(
      resumeAfterSignIn(
        {
          redirectPath: earlierReturn.redirectPath,
          sessionKey: 's1',
          earlierReturn,
        },
        ports,
      ),
    ).toEqual({ kind: 'back', to: '/discover' });
  });

  it('a new sign-in session or an expired record goes forward again', () => {
    const earlierReturn = { redirectPath: redirect, sessionKey: 's1' };
    expect(
      resumeAfterSignIn(
        { redirectPath: redirect, sessionKey: 's2', earlierReturn },
        ports,
      ).kind,
    ).toBe('forward');
    resumeAfterSignIn(
      { redirectPath: redirect, sessionKey: 's1', earlierReturn: null },
      ports,
    );
    expect(readEarlierSignIn({ ...ports, now: T0 + 11 * MIN })).toBeNull();
  });

  it('records nothing without a redirect or a session key', () => {
    resumeAfterSignIn(
      { redirectPath: null, sessionKey: 's1', earlierReturn: null },
      ports,
    );
    resumeAfterSignIn(
      { redirectPath: redirect, sessionKey: null, earlierReturn: null },
      ports,
    );
    expect(session.length).toBe(0);
  });

  it('reads the session key from the access token', async () => {
    const { getSessionKey } = await import('../../../src/checkout/checkout');
    expect(getSessionKey(jwt('abc'))).toBe('abc');
    expect(getSessionKey(null)).toBeNull();
  });
});

describe('clearing', () => {
  it('sign-out clears the handoff and the sign-in return but not the Google marker', () => {
    beginSignInWithHandoff({ pathname: PAY, search: '' }, GUEST, ports);
    resumeAfterSignIn(
      { redirectPath: PAY, sessionKey: 's1', earlierReturn: null },
      ports,
    );
    beginOAuthSignIn('google', ports);
    clearCheckoutSignIn(ports);
    expect(local.length).toBe(0);
    expect(readEarlierSignIn(ports)).toBeNull();
    expect(session.length).toBe(1);
  });

  it('prune drops an expired handoff and keeps a fresh one', () => {
    beginSignInWithHandoff({ pathname: PAY, search: '' }, GUEST, ports);
    pruneExpiredCheckout({ ...ports, now: T0 + 30 * MIN });
    expect(local.length).toBe(1);
    pruneExpiredCheckout({ ...ports, now: T0 + 61 * MIN });
    expect(local.length).toBe(0);
  });

  it('works with blocked storage', () => {
    const none: CheckoutPorts = { local: null, session: null, now: T0 };
    expect(
      beginSignInWithHandoff({ pathname: PAY, search: '' }, GUEST, none).state
        .from,
    ).toBe(`${PAY}?`);
    expect(readCheckout({ pathname: PAY, search: '?handoff=x' }, none)).toEqual(
      {},
    );
    expect(readEarlierSignIn(none)).toBeNull();
    expect(() => clearCheckoutSignIn(none)).not.toThrow();
  });
});
