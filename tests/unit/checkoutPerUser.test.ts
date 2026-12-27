// @vitest-environment jsdom
import { createElement, act, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { createQueryClient } from '../../src/lib/queryClient';
import type { Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  authLoading: false,
  userId: null as string | null,
  storedId: null as string | null,
  dbProfile: null as Record<string, unknown> | null,
  profile: { name: '' } as Record<string, unknown>,
  listing: null as unknown,
  createFree: vi.fn(),
  updateProfile: vi.fn(),
  sessionUserId: null as string | null,
  rpc: vi.fn(),
}));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: mocks.profile,
    bookingActions: { createFree: mocks.createFree },
    updateProfile: mocks.updateProfile,
    showToast: vi.fn(),
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    authLoading: mocks.authLoading,
    user: mocks.userId ? { id: mocks.userId } : null,
    getUserId: () => mocks.userId,
  }),
  useAccount: () => ({
    dbProfile: mocks.dbProfile,
    refreshProfileAndStudio: vi.fn(),
  }),
}));
vi.mock('../../src/lib/storedAuthUser', () => ({
  readStoredAuthUserId: () => mocks.storedId,
}));
vi.mock('../../src/components/booking/useLiveListing', () => ({
  useLiveListing: () => ({
    liveListing: mocks.listing,
    refreshListing: vi.fn(),
    recheckListing: vi.fn(),
    cancelListingRead: vi.fn(),
    readListing: vi.fn(),
    readAt: 0,
    fetchingListing: false,
  }),
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: vi.fn(),
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/lib/sessionUser', () => ({
  getSessionUser: async () => ({
    data: { user: { id: mocks.sessionUserId } },
    error: null,
  }),
}));
vi.mock('../../src/lib/supabase', () => ({
  supabase: { rpc: mocks.rpc },
  getSupabase: vi.fn(),
}));

import {
  dropCheckoutOnSignOut,
  holdCheckout,
} from '../../src/checkout/checkout';
import {
  confirmDeviceUser,
  signOutDeviceUser,
  stampDetails,
  visibleDetails,
} from '../../src/checkout/checkoutOwner';
import {
  readGuestHandoff,
  saveGuestHandoff,
} from '../../src/checkout/guestHandoff';
import BookingPayPage from '../../src/pages/BookingPayPage';
import BookingReviewPage from '../../src/pages/BookingReviewPage';
import { createSupabaseBookingActions } from '../../src/services/bookingActions';
import { getGuestDetails } from '../../shared/utils/navigation';

const session: Session = {
  id: 's1',
  listingId: 'l1',
  startsAt: '2099-08-20T11:00:00.000Z',
  endsAt: '2099-08-20T13:00:00.000Z',
  dateIso: '2099-08-20',
  startTime: '18:00',
  endTime: '20:00',
  capacity: 8,
  bookedSeats: 0,
  remainingSeats: 8,
  status: 'open',
};
const free = () =>
  makeWorkshop({ sessions: [session], price: 0, youthPrice: 0 });
const paid = () => makeWorkshop({ sessions: [session] });

let container: HTMLDivElement;
let root: Root;
let lastState: unknown;

function Probe() {
  lastState = useLocation().state;
  return null;
}

type Step = 'review' | 'pay';
let entry: { step: Step; state?: unknown; search: string };

function ui() {
  return createElement(
    MemoryRouter,
    {
      initialEntries: [
        {
          pathname: `/listings/clay-ari/${entry.step}`,
          search: entry.search,
          state: entry.state,
        },
      ],
    },
    createElement(
      Routes,
      null,
      createElement(Route, {
        path: '/listings/:slug/review',
        element: createElement(
          Fragment,
          null,
          createElement(Probe),
          createElement(BookingReviewPage),
        ),
      }),
      createElement(Route, {
        path: '/listings/:slug/pay',
        element: createElement(BookingPayPage),
      }),
      createElement(Route, { path: '*', element: createElement(Probe) }),
    ),
  );
}

const client = createQueryClient();
const render = () =>
  act(async () =>
    root.render(createElement(QueryClientProvider, { client }, ui())),
  );

async function open(step: Step, state?: unknown, search = '') {
  entry = { step, state, search: `?sessionId=s1&adults=1${search}` };
  if (mocks.userId) confirmDeviceUser(mocks.userId);
  await render();
}

// A reload or Back: the page mounts again with what history or storage still holds
async function reopen(step: Step, state?: unknown, search = '') {
  act(() => root.unmount());
  root = createRoot(container);
  await open(step, state, search);
}

async function becomes(
  userId: string | null,
  dbProfile: Record<string, unknown> | null = null,
) {
  if (userId) confirmDeviceUser(userId);
  else if (mocks.userId) signOutDeviceUser(mocks.userId);
  mocks.userId = userId;
  mocks.storedId = userId;
  mocks.dbProfile = dbProfile;
  await render();
}

const A = { display_name: 'Ann', contact_phone_or_line: '0811111111' };
const B = { display_name: 'Ben', contact_phone_or_line: '0822222222' };

const input = (selector: string) =>
  container.querySelector(selector) as HTMLInputElement | null;
const values = () => [
  input('#booking-guest-name')!.value,
  input('#booking-guest-contact')!.value,
  input('#booking-guest-note')!.value,
];
const payContact = () => input('#pay-guest-contact')?.value;

async function type(selector: string, value: string) {
  const el = input(selector)!;
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function typeAll() {
  await type('#booking-guest-name', 'Typed');
  await type('#booking-guest-contact', '0833333333');
  await type('#booking-guest-note', 'Nuts');
}

async function press(label: RegExp) {
  const button = [...container.querySelectorAll('button')].find((b) =>
    label.test(`${b.textContent} ${b.getAttribute('aria-label')}`),
  )!;
  await act(async () => button.click());
}

const carriedOn = () => getGuestDetails(lastState);

const owned = {
  guest: {
    name: 'Typed',
    contact: '0833333333',
    note: 'Nuts',
    ownerId: 'a',
  },
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  lastState = null;
  mocks.authLoading = false;
  mocks.userId = 'a';
  mocks.storedId = 'a';
  mocks.dbProfile = A;
  mocks.profile = { name: '' };
  mocks.listing = free();
  mocks.createFree.mockReset();
  mocks.updateProfile.mockReset();
  mocks.rpc.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Review step: the User changes (#784)', () => {
  it('shows the new User their own profile and an empty note', async () => {
    await open('review');
    await typeAll();
    await becomes('b', B);
    expect(values()).toEqual(['Ben', '0822222222', '']);
  });

  it('empties the fields on sign-out, then fills for the next User', async () => {
    await open('review', owned);
    await becomes(null);
    expect(values()).toEqual(['', '', '']);
    await becomes('b', B);
    expect(values()).toEqual(['Ben', '0822222222', '']);
  });

  it('keeps the typed details through a slow session refresh', async () => {
    await open('review');
    await typeAll();
    mocks.userId = null;
    mocks.dbProfile = null;
    await render();
    expect(values()).toEqual(['Typed', '0833333333', 'Nuts']);
    await becomes('a', A);
    expect(values()).toEqual(['Typed', '0833333333', 'Nuts']);
  });

  it('keeps what a visitor typed when the saved session is dead', async () => {
    mocks.userId = null;
    mocks.dbProfile = null;
    await open('review');
    await typeAll();
    mocks.storedId = null;
    await render();
    expect(values()).toEqual(['Typed', '0833333333', 'Nuts']);
    await becomes('a', A);
    expect(values()).toEqual(['Typed', '0833333333', 'Nuts']);
  });

  it('drops them when another User signs in after a dead session', async () => {
    mocks.userId = null;
    mocks.dbProfile = null;
    await open('review');
    await typeAll();
    mocks.storedId = null;
    await render();
    await becomes('b', B);
    expect(values()).toEqual(['Ben', '0822222222', '']);
  });

  it('drops unconfirmed details once their owner signed in and out', async () => {
    mocks.userId = null;
    mocks.dbProfile = null;
    await open('review');
    await typeAll();
    await press(/back to date/i);
    const older = lastState;
    await reopen('review', older);
    await becomes('a', A);
    await becomes(null);
    await reopen('review', older);
    expect(values()).toEqual(['', '', '']);
  });

  it('does not take the earlier contact from the saved profile', async () => {
    mocks.profile = { id: 'a', name: 'Ann', contact: '0811111111' };
    await open('review');
    await becomes('b', { display_name: 'Ben' });
    expect(values()).toEqual(['Ben', '', '']);
  });
});

describe('Details signed out, then signed in (#784)', () => {
  beforeEach(() => {
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
  });

  it('keeps them for the first User and drops them for the next', async () => {
    await open('review');
    await typeAll();
    await becomes('a', A);
    expect(values()).toEqual(['Typed', '0833333333', 'Nuts']);
    await becomes('b', B);
    expect(values()).toEqual(['Ben', '0822222222', '']);
  });

  it('does not bring them back from an older history entry', async () => {
    await open('review');
    await typeAll();
    await press(/back to date/i);
    const older = lastState;
    await reopen('review', older);
    await becomes('a', A);
    await becomes('b', B);
    await reopen('review', older);
    expect(values()).toEqual(['Ben', '0822222222', '']);
  });

  it('loads them on a page opened after another tab signed in', async () => {
    const visitor = { ownerId: null, confirmed: false };
    const state = { guest: stampDetails({ name: 'Typed' }, visitor) };
    confirmDeviceUser('a');
    await open('review', state);
    await becomes('a', A);
    expect(values()).toEqual(['Typed', '0811111111', '']);
  });

  it('loads a saved copy from the version before owners', async () => {
    const path = '/listings/clay-ari/review';
    saveGuestHandoff(
      path,
      { name: 'Old', contact: '0844444444', note: 'Vegan' },
      localStorage,
      Date.now(),
      'n1',
    );
    await open('review', undefined, '&handoff=n1');
    await becomes('a', A);
    expect(values()).toEqual(['Old', '0844444444', 'Vegan']);
  });

  const visitor = { ownerId: null, confirmed: false };
  const path = '/listings/clay-ari/review';
  const save = (guest: object) =>
    saveGuestHandoff(path, guest, localStorage, Date.now(), 'n1');
  const saved = () => readGuestHandoff(path, 'n1');

  it('keeps them for a Guest who only changes their account', () => {
    save(stampDetails({ name: 'Typed' }, visitor));
    confirmDeviceUser('empty');
    const restore = holdCheckout(`${path}?handoff=n1`);
    signOutDeviceUser('empty');
    restore();
    confirmDeviceUser('old');
    expect(visibleDetails(saved(), 'old').name).toBe('Typed');
  });

  it('passes hidden details on to their owner only (#803)', () => {
    confirmDeviceUser('a');
    signOutDeviceUser('a');
    confirmDeviceUser('empty');
    save({ name: 'Typed', ownerId: 'a' });
    const restore = holdCheckout(`${path}?handoff=n1`);
    // As sign-out does before the call above restores the copy
    signOutDeviceUser('empty');
    localStorage.removeItem('goooodstuff_guest_handoff_v2');
    restore();
    expect(saved()).toEqual({ name: 'Typed', ownerId: 'a' });
    confirmDeviceUser('c');
    expect(visibleDetails(saved(), 'c')).toEqual({});
    expect(visibleDetails(saved(), 'a')).toEqual({
      name: 'Typed',
      ownerId: 'a',
    });
  });

  it('keeps the epoch when a second tab repeats a step', () => {
    confirmDeviceUser('a');
    signOutDeviceUser('a');
    const details = stampDetails({ name: 'Typed' }, visitor);
    signOutDeviceUser('a');
    expect(visibleDetails(details, null)).toEqual(details);
    confirmDeviceUser('b');
    signOutDeviceUser('a');
    confirmDeviceUser('b');
    expect(visibleDetails(details, 'b')).toEqual(details);
  });

  it('loads visitor details when storage is blocked', () => {
    const details = stampDetails({ name: 'Typed' }, visitor, null);
    expect(visibleDetails(details, 'b', null).name).toBe('Typed');
  });
});

describe('A restored tab after the session ended unseen (#784)', () => {
  const visitor = { ownerId: null, confirmed: false };

  beforeEach(() => {
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
    mocks.authLoading = true;
  });

  // AuthContext ends the recorded User in the same step that auth settles
  async function settle() {
    signOutDeviceUser('a');
    mocks.authLoading = false;
    await render();
  }

  it('never fills the fields with details from before the sign-out', async () => {
    const guest = stampDetails({ name: 'Typed', note: 'Nuts' }, visitor);
    confirmDeviceUser('a');
    await open('review', { guest });
    expect(values()).toEqual(['', '', '']);
    await settle();
    expect(values()).toEqual(['', '', '']);
  });

  it('keeps what is typed on the open page', async () => {
    confirmDeviceUser('a');
    await open('review');
    await type('#booking-guest-name', 'Typed');
    await settle();
    expect(values()).toEqual(['Typed', '', '']);
    await press(/back to date/i);
    await reopen('review', lastState);
    expect(values()).toEqual(['Typed', '', '']);
  });

  it('loads details that are still valid once auth settles', async () => {
    const guest = stampDetails({ name: 'Typed' }, visitor);
    await open('review', { guest });
    await settle();
    expect(values()).toEqual(['Typed', '', '']);
  });
});

describe('A confirmed User whose session ends (#784)', () => {
  const typed = ['Typed', '0833333333', 'Nuts'];
  const bensOwn = ['Ben', '0822222222', ''];
  const signedOut = () => {
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
  };

  it.each([
    ['a', A, typed],
    ['b', B, bensOwn],
  ])(
    'carries unseen details from Pay, then %s signs in',
    async (id, db, shown) => {
      mocks.listing = paid();
      signedOut();
      await open('pay', owned);
      await press(/back to review/i);
      expect(carriedOn()).toMatchObject(owned.guest);
      await reopen('review', lastState);
      expect(values()).toEqual(['', '', '']);
      await becomes(id, db);
      expect(values()).toEqual(shown);
    },
  );

  it('keeps what was typed in the open fields of Review', async () => {
    await open('review');
    await typeAll();
    await becomes(null);
    expect(values()).toEqual(['', '', '']);
    await press(/back to date/i);
    const older = lastState;
    expect(getGuestDetails(older)).toMatchObject(owned.guest);
    await reopen('review', older);
    await becomes('a', A);
    expect(values()).toEqual(typed);
  });

  it('keeps the contact typed on Pay with the carried name and note', async () => {
    mocks.listing = paid();
    mocks.dbProfile = { display_name: 'Ann' };
    await open('pay', { guest: { name: 'Typed', note: 'Nuts', ownerId: 'a' } });
    await type('#pay-guest-contact', '0833333333');
    await becomes(null);
    expect(payContact()).toBe('');
    await press(/back to review/i);
    expect(carriedOn()).toMatchObject(owned.guest);
  });

  it.each([
    ['visitor', { name: 'Typed', epoch: 'old' }],
    ['unconfirmed', { name: 'Typed', ownerId: 'a', unconfirmed: true }],
  ])('never carries %s details that are hidden', async (_, guest) => {
    mocks.listing = paid();
    mocks.userId = 'b';
    mocks.storedId = 'b';
    mocks.dbProfile = {};
    await open('pay', { guest });
    await press(/back to review/i);
    expect(JSON.stringify(carriedOn())).not.toContain('Typed');
  });

  it('gives them to nobody else through an account change', async () => {
    const path = '/listings/clay-ari/review';
    saveGuestHandoff(path, owned.guest, localStorage, Date.now(), 'n1');
    // B signs in, then takes the way back to their other account
    confirmDeviceUser('b');
    const restore = holdCheckout(`${path}?handoff=n1`);
    signOutDeviceUser('b');
    localStorage.removeItem('goooodstuff_guest_handoff_v2');
    restore();
    // Still A's only
    expect(readGuestHandoff(path, 'n1')).toEqual(owned.guest);
    mocks.userId = 'c';
    mocks.storedId = 'c';
    mocks.dbProfile = {};
    await open('review', owned);
    expect(values()).toEqual(['', '', '']);
    await press(/back to date/i);
    expect(JSON.stringify(carriedOn())).not.toContain('Typed');
    // The first entry is still A's, so A alone gets them
    await reopen('review', owned);
    await becomes('a', A);
    expect(values()).toEqual(typed);
  });

  it('marks a visitor handoff with the User who resumes it', async () => {
    const guest = stampDetails(
      { name: 'Typed' },
      { ownerId: null, confirmed: false },
    );
    saveGuestHandoff(
      '/listings/clay-ari/review',
      guest,
      localStorage,
      Date.now(),
      'n1',
    );
    await open('review', undefined, '&handoff=n1');
    expect(carriedOn()).toMatchObject({ name: 'Typed', ownerId: 'a' });
  });
});

describe('Details typed beside the unseen ones (#784)', () => {
  const copy = '&handoff=';
  const nonce = () =>
    JSON.parse(localStorage.getItem('goooodstuff_guest_handoff_v2')!)
      .nonce as string;

  // A's session has ended and the page was loaded again: A types the contact once more
  async function typeAfterSessionEnd() {
    mocks.listing = paid();
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
    await open('pay', owned);
    expect(payContact()).toBe('');
    await type('#pay-guest-contact', '0899999999');
  }

  const merged = ['Typed', '0899999999', 'Nuts'];
  const bens = ['Ben', '0899999999', ''];

  it.each([
    ['a', A, merged],
    ['b', B, bens],
  ])('through the sign-in copy, then %s', async (id, db, shown) => {
    await typeAfterSessionEnd();
    await press(/sign in/i);
    await reopen('pay', undefined, copy + nonce());
    await becomes(id, db);
    await press(/back to review/i);
    await reopen('review', lastState);
    expect(values()).toEqual(shown);
  });

  it.each([
    ['a', A, merged],
    ['b', B, bens],
  ])('through history, then %s', async (id, db, shown) => {
    await typeAfterSessionEnd();
    await press(/back to review/i);
    await reopen('review', lastState);
    expect(values()).toEqual(['', '0899999999', '']);
    await becomes(id, db);
    expect(values()).toEqual(shown);
  });

  it.each([
    ['a', A, merged],
    ['b', B, bens],
  ])('on the open page, then %s', async (id, db, shown) => {
    await typeAfterSessionEnd();
    await becomes(id, db);
    await press(/back to review/i);
    expect(JSON.stringify(carriedOn()).includes('Nuts')).toBe(id === 'a');
    await reopen('review', lastState);
    expect(values()).toEqual(shown);
  });

  // A signs in the wrong way, which makes an empty User, then takes “I already have an account”
  async function changeAccount() {
    await typeAfterSessionEnd();
    await press(/sign in/i);
    const code = nonce();
    act(() => root.unmount());
    root = createRoot(container);
    confirmDeviceUser('empty');
    const restore = holdCheckout(`/listings/clay-ari/pay?handoff=${code}`);
    signOutDeviceUser('empty');
    localStorage.removeItem('goooodstuff_guest_handoff_v2');
    restore();
    return code;
  }

  it.each([
    ['a', A, merged],
    ['b', B, bens],
  ])('through an account change, then %s (#803)', async (id, db, shown) => {
    const code = await changeAccount();
    await open('pay', undefined, copy + code);
    await becomes(id, db);
    await press(/back to review/i);
    expect(JSON.stringify(carriedOn()).includes('Nuts')).toBe(id === 'a');
    await reopen('review', lastState);
    expect(values()).toEqual(shown);
  });

  it('keeps what the owner typed over what is hidden, field by field', () => {
    const typed = { name: 'New', contact: '0899999999', note: 'New note' };
    const unseen = { ...owned.guest };
    expect(visibleDetails({ ...typed, unseen }, 'a')).toEqual({
      ...typed,
      ownerId: 'a',
    });
    expect(visibleDetails({ name: 'New', unseen }, 'a')).toEqual({
      ...unseen,
      name: 'New',
    });
  });

  it('shows the typed contact to the owner who opens the page signed in', async () => {
    const guest = { contact: '0899999999', unseen: owned.guest };
    await open('review', { guest });
    expect(values()).toEqual(['Typed', '0899999999', 'Nuts']);
  });

  it('leaves a field empty that the person saw and emptied', async () => {
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
    const visitor = { ownerId: null, confirmed: false };
    const typedSince = stampDetails({ contact: '0899999999' }, visitor);
    await open('review', { guest: { ...typedSince, unseen: owned.guest } });
    await type('#booking-guest-contact', '');
    await press(/back to date/i);
    await reopen('review', lastState);
    await becomes('a', {});
    expect(values()).toEqual(['Typed', '', 'Nuts']);
  });

  it('keeps the name and note when a session ends on Pay after they were adopted', async () => {
    mocks.listing = paid();
    const visitor = { ownerId: null, confirmed: false };
    const guest = stampDetails({ name: 'Typed', note: 'Nuts' }, visitor);
    await open('pay', { guest });
    await becomes(null);
    await press(/back to review/i);
    expect(carriedOn()).toMatchObject({
      name: 'Typed',
      note: 'Nuts',
      ownerId: 'a',
    });
  });
});

describe('The saved copy for sign-in (#784)', () => {
  const key = 'goooodstuff_guest_handoff_v2';
  const path = '/listings/clay-ari/review';

  it('is removed once its owner has used it', async () => {
    saveGuestHandoff(path, owned.guest, localStorage, Date.now(), 'n1');
    await open('review', undefined, '&handoff=n1');
    expect(values()).toEqual(['Typed', '0833333333', 'Nuts']);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('is removed after its hour on a checkout visit', async () => {
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    saveGuestHandoff(path, owned.guest, localStorage, twoHoursAgo, 'n1');
    await open('review');
    expect(localStorage.getItem(key)).toBeNull();
  });
});

describe('While auth loads with only a saved session (#784)', () => {
  const visitor = { ownerId: null, confirmed: false };
  const unconfirmed = () =>
    stampDetails(
      { name: 'Typed', contact: '0833333333' },
      { ownerId: 'a', confirmed: false },
    );
  const carried = () =>
    stampDetails({ name: 'Typed', contact: '0833333333' }, visitor);

  beforeEach(() => {
    mocks.userId = null;
    mocks.storedId = 'a';
    mocks.dbProfile = null;
    mocks.authLoading = true;
  });

  const loaded = async () => {
    mocks.authLoading = false;
    await becomes('a', A);
  };
  // Over 3 seconds: auth settles with the User still known only from storage
  const slow = async () => {
    mocks.authLoading = false;
    await render();
  };

  it.each([
    ['session restored', loaded],
    ['slow refresh', slow],
  ])('fills Review once auth settles: %s', async (_, settle) => {
    await open('review', { guest: carried() });
    expect(values()).toEqual(['', '', '']);
    await settle();
    expect(values()).toEqual(['Typed', '0833333333', '']);
  });

  it('does not overwrite what is typed meanwhile', async () => {
    await open('review', { guest: carried() });
    await type('#booking-guest-name', 'Now');
    await loaded();
    expect(values()).toEqual(['Now', '0833333333', '']);
  });

  it.each([
    ['session restored', loaded],
    ['slow refresh', slow],
  ])('never shows the Pay contact field: %s', async (_, settle) => {
    mocks.listing = paid();
    await open('pay', { guest: carried() });
    expect(payContact()).toBeUndefined();
    await settle();
    expect(payContact()).toBeUndefined();
    await press(/back to review/i);
    expect(JSON.stringify(carriedOn())).toContain('0833333333');
  });

  it('shows the Pay contact field after settling with nothing carried', async () => {
    mocks.listing = paid();
    await open('pay');
    expect(payContact()).toBeUndefined();
    await loaded();
    expect(payContact()).toBe('0811111111');
  });

  it.each([
    ['visitor', carried],
    ['unconfirmed', unconfirmed],
  ])('never fills %s details of a dead session', async (_, details) => {
    confirmDeviceUser('a');
    const guest = details();
    await open('review', { guest });
    expect(values()).toEqual(['', '', '']);
    mocks.storedId = null;
    signOutDeviceUser('a');
    await slow();
    expect(values()).toEqual(['', '', '']);
  });
});

describe('Details of an earlier User in history (#784)', () => {
  it.each(['b', null])('are not shown on Review to %s', async (userId) => {
    mocks.userId = userId;
    mocks.storedId = userId;
    mocks.dbProfile = userId ? B : null;
    await open('review', owned);
    expect(values()).toEqual(userId ? ['Ben', '0822222222', ''] : ['', '', '']);
  });

  it('are not shown on Pay, nor carried back to Review', async () => {
    mocks.listing = paid();
    mocks.userId = 'b';
    mocks.storedId = 'b';
    mocks.dbProfile = B;
    await open('pay', owned);
    expect(payContact()).toBe('0822222222');
    await press(/back to review/i);
    expect(JSON.stringify(carriedOn())).not.toContain('Typed');
    expect(JSON.stringify(carriedOn())).not.toContain('Nuts');
  });
});

describe('Hidden details at sign-in (#784)', () => {
  it.each([
    ['another User', { ...owned.guest }, 'a'],
    ['an earlier visitor', { name: 'Typed', note: 'Nuts', epoch: 'old' }, null],
  ])('of %s are never written as the typed ones', async (_, guest, owner) => {
    mocks.listing = paid();
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
    await open('pay', { guest });
    await type('#pay-guest-contact', '0899999999');
    await press(/sign in/i);
    const { unseen, ...typed } = JSON.parse(
      localStorage.getItem('goooodstuff_guest_handoff_v2')!,
    ).guest;
    expect(typed).toEqual({
      contact: '0899999999',
      epoch: expect.any(String),
    });
    // Only a confirmed User's go along, still marked as theirs
    expect(unseen?.ownerId ?? null).toBe(owner);
  });
});

describe('Pay step (#784)', () => {
  beforeEach(() => {
    mocks.listing = paid();
  });

  it('replaces the contact of the earlier User', async () => {
    await open('pay');
    expect(payContact()).toBe('0811111111');
    await becomes('b', B);
    expect(payContact()).toBe('0822222222');
  });

  it('drops the carried details and shows the contact field again', async () => {
    await open('pay', owned);
    expect(payContact()).toBeUndefined();
    await becomes('b', { display_name: 'Ben' });
    expect(payContact()).toBe('');
  });

  it('does not copy a saved contact before the User is known', async () => {
    mocks.profile = { id: 'a', name: 'Ann', contact: '0811111111' };
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
    await open('pay');
    await becomes('b', { display_name: 'Ben' });
    expect(payContact()).toBe('');
  });
});

describe('Free Booking during a User change (#784)', () => {
  it('writes nothing for the new User and shows them no message', async () => {
    let answer!: (value: unknown) => void;
    mocks.createFree.mockReturnValue(new Promise((r) => (answer = r)));
    await open('review');
    await press(/booking/i);
    expect(mocks.createFree.mock.calls[0][0]).toMatchObject({ ownerId: 'a' });
    await becomes('b', B);
    await act(async () =>
      answer({ booking: null, error: 'Please sign in before booking.' }),
    );
    expect(mocks.updateProfile).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('is not made when the session is another User', async () => {
    mocks.sessionUserId = 'b';
    const result = await createSupabaseBookingActions().createFree({
      ownerId: 'a',
      sessionId: 's1',
      adults: 1,
      youths: 0,
      guestName: 'Ann',
      guestContact: '0811111111',
    });
    expect(result.booking).toBeNull();
    expect(result.error).toBeTruthy();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe('History state holds no details (#830)', () => {
  const inTab = () => {
    const saved = Object.values({ ...sessionStorage }).join();
    return `${JSON.stringify(lastState)} ${saved}`;
  };

  async function pressLink(selector: string) {
    const el = container.querySelector(selector) as HTMLElement;
    await act(async () => el.click());
  }

  it('from Review to Pay, and nothing is left after a chosen sign-out', async () => {
    mocks.listing = paid();
    await open('review');
    await typeAll();
    await press(/back to date/i);
    expect(JSON.stringify(lastState)).not.toMatch(/Typed|0833333333|Nuts/);
    const entry = lastState;
    await reopen('review', entry);
    expect(values()).toEqual(['Typed', '0833333333', 'Nuts']);
    act(() => root.unmount());
    root = createRoot(container);
    dropCheckoutOnSignOut();
    await becomes(null);
    await reopen('review', entry);
    expect(values()).toEqual(['', '', '']);
    expect(inTab()).not.toMatch(/Typed|0833333333|Nuts/);
    await becomes('a', A);
    expect(values()).toEqual(['Ann', '0811111111', '']);
  });

  it('saves nothing while someone types, only when they move on', async () => {
    await open('review');
    await typeAll();
    expect(sessionStorage.length).toBe(0);
    await pressLink('a[href*="/book?"]');
    expect(carriedOn()).toMatchObject(owned.guest);
    expect(JSON.stringify(lastState)).not.toContain('Typed');
  });

  it('an open page saves nothing of a User who chose to sign out', async () => {
    await open('review', owned);
    await type('#booking-guest-note', 'Shellfish');
    // In another tab
    dropCheckoutOnSignOut();
    await becomes(null);
    await press(/back to date/i);
    expect(carriedOn()).toEqual({});
    expect(inTab()).not.toMatch(/Typed|0833333333|Nuts|Shellfish/);
  });

  it('an earlier chosen sign-out does not count for a session that ends later', async () => {
    mocks.userId = null;
    mocks.storedId = null;
    mocks.dbProfile = null;
    await open('review');
    dropCheckoutOnSignOut();
    await becomes('a', A);
    await typeAll();
    await becomes(null);
    await press(/back to date/i);
    expect(carriedOn()).toMatchObject(owned.guest);
  });
});
