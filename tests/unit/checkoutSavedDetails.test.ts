// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearCheckoutSignIn,
  dropCheckoutOnSignOut,
  holdCheckout,
  readCheckout,
  saveCheckoutInHistory,
  watchCheckoutSignOut,
} from '../../src/checkout/checkout';
import { saveGuestHandoff } from '../../src/checkout/guestHandoff';
import {
  createListingNavState,
  getGuestDetails,
} from '../../shared/utils/navigation';

const DETAILS = 'goooodstuff_checkout_details_v1';
const SIGN_OUT = 'goooodstuff_checkout_sign_out';
const NOK = { name: 'Nok', contact: '0833333333', note: 'Nuts', ownerId: 'a' };

const put = (guest = NOK) => createListingNavState('/discover', guest);
const count = () =>
  JSON.parse(sessionStorage.getItem(DETAILS) ?? '{"entries":[]}').entries
    .length as number;

beforeEach(() => {
  // Also empties what a test with blocked storage left in memory
  dropCheckoutOnSignOut();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => vi.restoreAllMocks());

describe('checkout details behind a history entry (#830)', () => {
  it('leaves only a key in history state', () => {
    const state = put();
    expect(state).toEqual({ from: '/discover', guestKey: expect.any(String) });
    expect(JSON.stringify(state)).not.toMatch(/Nok|0833333333|Nuts/);
    expect(getGuestDetails(state)).toEqual(NOK);
  });

  it('adds no key when there are no details', () => {
    expect(createListingNavState('/discover', {})).toEqual({
      from: '/discover',
    });
    expect(count()).toBe(0);
  });

  it('keeps different details for each entry, and the hidden ones', () => {
    const first = put();
    const second = put({ ...NOK, name: 'Mint' });
    const third = createListingNavState('/discover', {
      contact: '0899999999',
      unseen: NOK,
    });
    expect(getGuestDetails(first).name).toBe('Nok');
    expect(getGuestDetails(second).name).toBe('Mint');
    expect(getGuestDetails(third)).toEqual({
      contact: '0899999999',
      unseen: NOK,
    });
  });

  it('saves equal details once and drops the oldest over the limit', () => {
    const first = put();
    expect(put()).toEqual(first);
    expect(count()).toBe(1);
    const states = Array.from({ length: 80 }, (_, i) =>
      put({ ...NOK, name: `Name ${i}` }),
    );
    expect(count()).toBe(50);
    expect(getGuestDetails(first)).toEqual({});
    expect(getGuestDetails(states[79]).name).toBe('Name 79');
  });

  it('still reads an entry of the version before this one', () => {
    expect(readCheckout({ state: { from: '/discover', guest: NOK } })).toEqual(
      NOK,
    );
  });

  it('ignores a damaged saved value', () => {
    const state = put();
    for (const raw of ['{', 'null', '{"entries":[null,1]}']) {
      sessionStorage.setItem(DETAILS, raw);
      expect(getGuestDetails(state)).toEqual({});
    }
    expect(getGuestDetails(put())).toEqual(NOK);
  });
});

describe('sign-out and the saved details (#830)', () => {
  it('a chosen sign-out removes them for every entry', () => {
    const states = [put(), put({ ...NOK, name: 'Mint' })];
    dropCheckoutOnSignOut();
    expect(sessionStorage.getItem(DETAILS)).toBeNull();
    for (const state of states) expect(getGuestDetails(state)).toEqual({});
    expect(getGuestDetails(put())).toEqual(NOK);
  });

  it('a session that the server ended keeps them', () => {
    const state = put();
    clearCheckoutSignIn();
    expect(getGuestDetails(state)).toEqual(NOK);
    expect(localStorage.getItem(SIGN_OUT)).toBeNull();
  });

  it('another open tab removes its own at once', () => {
    const stop = watchCheckoutSignOut();
    put();
    localStorage.setItem(SIGN_OUT, 'other-tab');
    window.dispatchEvent(new StorageEvent('storage', { key: SIGN_OUT }));
    expect(sessionStorage.getItem(DETAILS)).toBeNull();
    stop();
  });

  it('a tab restored after the sign-out removes them at the start', () => {
    const state = put();
    localStorage.setItem(SIGN_OUT, 'while-closed');
    watchCheckoutSignOut()();
    expect(sessionStorage.getItem(DETAILS)).toBeNull();
    expect(getGuestDetails(state)).toEqual({});
  });

  it('other storage changes, such as an ended session, keep them', () => {
    const stop = watchCheckoutSignOut();
    const state = put();
    localStorage.setItem('goooodstuff_checkout_user', '{}');
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'goooodstuff_checkout_user' }),
    );
    expect(getGuestDetails(state)).toEqual(NOK);
    stop();
  });

  it('“I already have an account” still hands its details over', () => {
    const path = '/listings/yoga/review';
    const guest = { name: 'Nok' };
    saveGuestHandoff(path, guest, localStorage, Date.now(), 'n1');
    const entry = put();
    const restore = holdCheckout(`${path}?handoff=n1`);
    dropCheckoutOnSignOut();
    restore();
    expect(
      readCheckout({ pathname: path, search: '?handoff=n1', state: null }).name,
    ).toBe('Nok');
    expect(getGuestDetails(entry)).toEqual({});
  });
});

describe('blocked storage (#830)', () => {
  it('keeps the details in memory, never in history state', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { state } = saveCheckoutInHistory(
      { pathname: '/listings/yoga/pay', search: '', state: null },
      NOK,
    );
    const second = put({ ...NOK, name: 'Mint' });
    expect(JSON.stringify(state)).not.toContain('Nok');
    expect(getGuestDetails(state)).toEqual(NOK);
    expect(getGuestDetails(second).name).toBe('Mint');
    dropCheckoutOnSignOut();
    expect(getGuestDetails(state)).toEqual({});
    expect(getGuestDetails(put())).toEqual(NOK);
  });

  it('keeps earlier entries when storage becomes full', () => {
    const first = put();
    const full = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('full');
      });
    const second = put({ ...NOK, name: 'Mint' });
    expect(getGuestDetails(first).name).toBe('Nok');
    expect(getGuestDetails(second).name).toBe('Mint');
    full.mockRestore();
    put({ ...NOK, name: 'Ploy' });
    expect(count()).toBe(3);
  });
});
