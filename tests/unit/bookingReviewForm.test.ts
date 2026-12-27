// @vitest-environment jsdom
import { changeAppLanguage } from '../../src/i18n/i18n';
import { createElement, act, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import type { Listing, Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  auth: {} as Record<string, unknown>,
  account: {} as Record<string, unknown>,
  listing: null as unknown,
  createFree: vi.fn(),
  updateProfile: vi.fn(),
  refreshListing: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => mocks.store,
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.account,
}));
vi.mock('../../src/components/booking/useLiveListing', () => ({
  useLiveListing: () => ({
    liveListing: mocks.listing,
    refreshListing: mocks.refreshListing,
    fetchingListing: false,
  }),
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: mocks.invalidate,
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));

import BookingDatePage from '../../src/pages/BookingDatePage';
import {
  getGuestDetails,
  getListingOrigin,
} from '../../shared/utils/navigation';
import BookingReviewPage from '../../src/pages/BookingReviewPage';

const session: Session = {
  id: 's1',
  listingId: 'l1',
  startsAt: '2099-08-20T11:00:00.000Z',
  endsAt: '2026-08-20T13:00:00.000Z',
  dateIso: '2026-08-20',
  startTime: '18:00',
  endTime: '20:00',
  capacity: 8,
  bookedSeats: 0,
  remainingSeats: 8,
  status: 'open',
};

const SOLD_OUT = 'This session is sold out or no longer open';
const NAME = '#booking-guest-name';
const CONTACT = '#booking-guest-contact';
const NOTE = '#booking-guest-note';
const CONTACT_ERROR =
  'Please enter your Thai phone number or LINE ID so the Host can reach you.';

let container: HTMLDivElement;
let root: Root;
let lastPath: { pathname: string; search: string; state: unknown } | null;

function Probe() {
  const location = useLocation();
  lastPath = {
    pathname: location.pathname,
    search: location.search,
    state: location.state,
  };
  return createElement('p', null, 'probe');
}

function setListing(overrides: Partial<Listing> = {}) {
  mocks.listing = makeWorkshop({ sessions: [session], ...overrides });
}

function setStore(profile: Record<string, unknown> = { name: '' }) {
  mocks.store = {
    profile,
    bookingActions: { createFree: mocks.createFree },
    updateProfile: mocks.updateProfile,
    showToast: vi.fn(),
  };
}

function setAccount(dbProfile: Record<string, unknown> | null = null) {
  mocks.account = { dbProfile, refreshProfileAndStudio: vi.fn() };
}

function ui(state?: unknown) {
  return createElement(
    MemoryRouter,
    {
      initialEntries: [
        {
          pathname: '/listings/clay-ari/review',
          search: '?sessionId=s1&adults=2&youth=1',
          state,
        },
      ],
    },
    createElement(
      Routes,
      null,
      createElement(Route, {
        path: '/listings/:slug/review',
        element: createElement(BookingReviewPage),
      }),
      createElement(Route, {
        path: '/listings/:slug/book',
        element: createElement(
          Fragment,
          null,
          createElement(Probe),
          createElement(BookingDatePage),
        ),
      }),
      createElement(Route, { path: '*', element: createElement(Probe) }),
    ),
  );
}

async function render(state?: unknown) {
  await act(async () => root.render(ui(state)));
}

async function rerender(state?: unknown) {
  await render(state);
}

function field(selector: string) {
  return container.querySelector(selector) as HTMLInputElement;
}

async function type(selector: string, value: string) {
  const el = field(selector);
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function cta() {
  return [...container.querySelectorAll('button')].find((b) =>
    /BOOKING|PAYMENT|SIGN IN|SOLD OUT/.test(b.textContent ?? ''),
  )!;
}

async function clickCta() {
  await act(async () => cta().click());
}

function contactError() {
  return container.querySelector('#booking-contact-error')?.textContent ?? null;
}

function submitError() {
  return container.querySelector('[role="alert"]:not(#booking-contact-error)')
    ?.textContent;
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  lastPath = null;
  mocks.createFree.mockReset();
  mocks.updateProfile.mockReset();
  mocks.refreshListing.mockReset();
  mocks.invalidate.mockReset();
  mocks.auth = {
    authLoading: false,
    user: { id: 'u1' },
    getUserId: () => 'u1',
  };
  setListing();
  setStore();
  setAccount();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Review Booking: language change (#666)', () => {
  afterEach(() => act(() => changeAppLanguage('en')));

  it('keeps the Checkout in progress and translates the shown error', async () => {
    await render();
    await type(NAME, 'Panisara');
    await type(NOTE, 'Vegan');
    await act(async () => cta().click());
    expect(contactError()).toBe(CONTACT_ERROR);

    await act(() => changeAppLanguage('th'));

    expect(field(NAME).value).toBe('Panisara');
    expect(field(NOTE).value).toBe('Vegan');
    expect(contactError()).toBe(
      'กรุณากรอกเบอร์โทรศัพท์ในไทยหรือ LINE ID เพื่อให้โฮสต์ติดต่อคุณได้',
    );
    expect(container.textContent).toContain('ตรวจสอบการจอง');
  });
});

describe('Review Booking: prefill', () => {
  it('starts from the details carried in the checkout state', async () => {
    setAccount({ display_name: 'Db Name', contact_phone_or_line: '0899' });
    await render({
      guest: { name: 'State Name', contact: '081', note: 'Vegan' },
    });
    expect(field(NAME).value).toBe('State Name');
    expect(field(CONTACT).value).toBe('081');
    expect(field(NOTE).value).toBe('Vegan');
  });

  it('falls back to the account profile, then the saved profile', async () => {
    setAccount({ display_name: ' Db Name ', contact_phone_or_line: ' 0899 ' });
    setStore({ id: 'u1', name: 'Local', contact: '0811' });
    await render();
    expect(field(NAME).value).toBe('Db Name');
    expect(field(CONTACT).value).toBe('0899');

    act(() => root.unmount());
    root = createRoot(container);
    setAccount(null);
    setStore({ id: 'u1', name: ' Local ', contact: '0811' });
    await render();
    expect(field(NAME).value).toBe('Local');
    expect(field(CONTACT).value).toBe('0811');
  });

  it('does not seed the name from the placeholder profile of another or no User', async () => {
    setAccount(null);
    setStore({ name: 'Panisara' });
    await render();
    expect(field(NAME).value).toBe('');
    act(() => root.unmount());
    root = createRoot(container);
    setStore({ id: 'u2', name: 'Other' });
    await render();
    expect(field(NAME).value).toBe('');
  });

  it('ignores an email in the saved profile contact', async () => {
    setStore({ name: 'Local', contact: 'a@b.co' });
    await render();
    expect(field(CONTACT).value).toBe('');
  });

  it('fills name and contact when the profile loads late', async () => {
    await render();
    expect(field(NAME).value).toBe('');
    expect(field(CONTACT).value).toBe('');
    setAccount({ display_name: 'Late Name', contact_phone_or_line: '0822' });
    await rerender();
    expect(field(NAME).value).toBe('Late Name');
    expect(field(CONTACT).value).toBe('0822');
  });

  it('does not overwrite what the Guest typed when the profile loads late', async () => {
    await render();
    await type(NAME, 'Typed');
    await type(CONTACT, '0900');
    setAccount({ display_name: 'Late Name', contact_phone_or_line: '0822' });
    await rerender();
    expect(field(NAME).value).toBe('Typed');
    expect(field(CONTACT).value).toBe('0900');
  });

  it('keeps a cleared name and contact empty while the profile has a value', async () => {
    setAccount({ display_name: 'Db Name', contact_phone_or_line: '0899' });
    await render();
    await type(NAME, '');
    await type(CONTACT, '');
    expect(field(NAME).value).toBe('');
    expect(field(CONTACT).value).toBe('');
    setAccount({ display_name: 'New Name', contact_phone_or_line: '0822' });
    await rerender();
    expect(field(NAME).value).toBe('');
    expect(field(CONTACT).value).toBe('');
  });

  it('keeps a field empty that the Guest typed in and cleared before the profile loads', async () => {
    await render();
    await type(NAME, 'A');
    await type(NAME, '');
    setAccount({ display_name: 'Late Name', contact_phone_or_line: '0822' });
    await rerender();
    expect(field(NAME).value).toBe('');
    expect(field(CONTACT).value).toBe('0822');
  });

  it('leaves an emptied field empty when the profile has no value', async () => {
    await render({ guest: { name: 'State', contact: '081' } });
    await type(NAME, '');
    await type(CONTACT, '');
    expect(field(NAME).value).toBe('');
    expect(field(CONTACT).value).toBe('');
  });
});

describe('Review Booking: contact check', () => {
  it('shows the contact error on a free Booking and creates nothing', async () => {
    setListing({ price: 0, youthPrice: 0 });
    await render();
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
    expect(field(CONTACT).getAttribute('aria-invalid')).toBe('true');
    expect(mocks.createFree).not.toHaveBeenCalled();
  });

  it('treats a blank contact as missing, on a paid Booking too', async () => {
    await render();
    await type(CONTACT, '   ');
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
    expect(lastPath).toBeNull();
  });

  it('clears the error as soon as the contact changes', async () => {
    await render();
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
    await type(CONTACT, '0');
    expect(contactError()).toBeNull();
  });

  it('clears the error when the contact is emptied again', async () => {
    await render();
    await clickCta();
    await type(CONTACT, '0');
    await type(CONTACT, '');
    expect(contactError()).toBeNull();
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
  });

  it('clears the error when the profile fills the contact late', async () => {
    await render();
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
    setAccount({ contact_phone_or_line: '0822' });
    await rerender();
    expect(field(CONTACT).value).toBe('0822');
    expect(contactError()).toBeNull();
  });

  it('shows the error and creates nothing when the Guest cleared a saved contact', async () => {
    setListing({ price: 0, youthPrice: 0 });
    setAccount({ display_name: 'Db Name', contact_phone_or_line: '0899' });
    await render();
    await type(CONTACT, '');
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
    expect(field(CONTACT).value).toBe('');
    expect(mocks.createFree).not.toHaveBeenCalled();
  });

  it('keeps the error when only the name changes', async () => {
    await render();
    await clickCta();
    await type(NAME, 'Someone');
    expect(contactError()).toBe(CONTACT_ERROR);
  });

  it('shows the error again on a second press and goes on once it is fixed', async () => {
    await render();
    await clickCta();
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
    await type(CONTACT, '081');
    await clickCta();
    expect(contactError()).toBeNull();
    expect(lastPath?.pathname).toBe('/listings/clay-ari/pay');
  });
});

describe('Review Booking: order of checks', () => {
  it('sends a signed-out Guest to sign in without the contact error', async () => {
    mocks.auth = { authLoading: false, user: null };
    await render();
    expect(cta().textContent).toBe('SIGN IN TO BOOK');
    await clickCta();
    expect(contactError()).toBeNull();
    expect(lastPath?.pathname).toBe('/login');
    const redirect = new URLSearchParams(lastPath?.search).get('redirect');
    const target = new URL(redirect ?? '', 'http://localhost');
    expect(target.pathname).toBe('/listings/clay-ari/review');
    expect(target.searchParams.get('sessionId')).toBe('s1');
    expect(target.searchParams.get('adults')).toBe('2');
    expect(target.searchParams.get('youth')).toBe('1');
  });

  it('checks the contact before the Session on a free Booking', async () => {
    setListing({ price: 0, youthPrice: 0, sessions: [] });
    await render();
    await clickCta();
    expect(contactError()).toBe(CONTACT_ERROR);
    expect(submitError()).toBeUndefined();
    await type(CONTACT, '081');
    await clickCta();
    expect(submitError()).toBe(
      'Please select an upcoming session before confirming.',
    );
    expect(mocks.createFree).not.toHaveBeenCalled();
  });
});

describe('Review Booking: free Booking', () => {
  beforeEach(() => setListing({ price: 0, youthPrice: 0 }));

  it('creates the Booking with trimmed details and opens the Ticket', async () => {
    mocks.createFree.mockResolvedValue({ booking: { id: 'b9' }, error: null });
    await render();
    await type(NAME, '  Ann ');
    await type(CONTACT, ' 081 ');
    await type(NOTE, '  Vegan  ');
    await clickCta();
    expect(mocks.createFree).toHaveBeenCalledExactlyOnceWith({
      ownerId: 'u1',
      sessionId: 's1',
      adults: 2,
      youths: 1,
      guestName: 'Ann',
      guestContact: '081',
      guestNote: 'Vegan',
    });
    expect(mocks.invalidate).toHaveBeenCalledWith('clay-ari');
    expect(mocks.updateProfile).toHaveBeenCalledWith({
      name: 'Ann',
      contact: '081',
    });
    expect(lastPath?.pathname).toBe('/booking/b9/ticket');
  });

  it('sends a null note and falls back to the profile name, then Guest', async () => {
    mocks.createFree.mockResolvedValue({ booking: { id: 'b9' }, error: null });
    setAccount({ display_name: 'Db Name' });
    await render({ guest: { contact: '081' } });
    await type(NAME, '   ');
    await clickCta();
    expect(mocks.createFree.mock.calls[0][0]).toMatchObject({
      guestName: 'Db Name',
      guestNote: null,
    });

    mocks.createFree.mockClear();
    act(() => root.unmount());
    root = createRoot(container);
    setAccount(null);
    setStore({ name: '' });
    await render({ guest: { contact: '081' } });
    await clickCta();
    expect(mocks.createFree.mock.calls[0][0]).toMatchObject({
      guestName: 'Guest',
    });
  });

  it('shows the service error and refreshes the Listing', async () => {
    mocks.createFree.mockResolvedValue({ booking: null, error: SOLD_OUT });
    await render({ guest: { contact: '081' } });
    await clickCta();
    expect(submitError()).toBe(SOLD_OUT);
    expect(mocks.updateProfile).not.toHaveBeenCalled();
    expect(mocks.refreshListing).toHaveBeenCalledTimes(1);
    expect(lastPath).toBeNull();
  });

  it('shows a default error when no Booking comes back', async () => {
    mocks.createFree.mockResolvedValue({ booking: null, error: null });
    await render({ guest: { contact: '081' } });
    await clickCta();
    expect(submitError()).toBe(
      'Unable to confirm your booking right now. Please try again.',
    );
  });

  it('clears an earlier error when the contact check passes again', async () => {
    mocks.createFree.mockResolvedValueOnce({ booking: null, error: SOLD_OUT });
    await render({ guest: { contact: '081' } });
    await clickCta();
    expect(submitError()).toBe(SOLD_OUT);
    mocks.createFree.mockResolvedValueOnce({
      booking: { id: 'b2' },
      error: null,
    });
    await clickCta();
    expect(lastPath?.pathname).toBe('/booking/b2/ticket');
  });
});

describe('Review Booking: paid Booking', () => {
  it('passes the trimmed details and the Guest counts to the payment screen', async () => {
    await render({ from: '/bookings' });
    await type(NAME, '  Ann ');
    await type(CONTACT, ' 081 ');
    await type(NOTE, ' Vegan ');
    await clickCta();
    expect(lastPath?.pathname).toBe('/listings/clay-ari/pay');
    const params = new URLSearchParams(lastPath!.search);
    expect(Object.fromEntries(params)).toMatchObject({
      sessionId: 's1',
      adults: '2',
      youth: '1',
    });
    expect(getListingOrigin(lastPath?.state)).toBe('/bookings');
    expect(getGuestDetails(lastPath?.state)).toEqual({
      name: 'Ann',
      contact: '081',
      note: 'Vegan',
      ownerId: 'u1',
    });
    expect(mocks.createFree).not.toHaveBeenCalled();
  });

  it('leaves out a blank name and note', async () => {
    await render();
    await type(CONTACT, '081');
    await clickCta();
    expect(getListingOrigin(lastPath?.state)).toBe('/discover');
    expect(getGuestDetails(lastPath?.state)).toEqual({
      contact: '081',
      ownerId: 'u1',
    });
  });

  it('keeps the Guest counts the Guest chose', async () => {
    await render();
    await type(CONTACT, '081');
    await clickCta();
    expect(new URLSearchParams(lastPath!.search).get('adults')).toBe('2');
  });
});

describe('Review Booking: change the date and come back (#690)', () => {
  const guest = { name: 'Ann', contact: '081', note: 'Vegan' };

  it.each([
    ['the back button', '[aria-label="Back to date selection"]'],
    ['the Edit link', 'a[href*="/book?"]'],
  ])('%s keeps the name, contact and note', async (_, selector) => {
    await render({ from: '/bookings' });
    await type(NAME, guest.name);
    await type(CONTACT, guest.contact);
    await type(NOTE, guest.note);
    await act(async () =>
      container.querySelector<HTMLElement>(selector)!.click(),
    );
    expect(lastPath?.pathname).toBe('/listings/clay-ari/book');
    expect(getListingOrigin(lastPath?.state)).toBe('/bookings');
    expect(getGuestDetails(lastPath?.state)).toEqual({
      ...guest,
      ownerId: 'u1',
    });
    expect(lastPath?.search).not.toMatch(/Ann|081|Vegan/);

    const next = [...container.querySelectorAll('button')].find((b) =>
      /continue/i.test(b.textContent ?? ''),
    )!;
    await act(async () => next.click());
    expect(field(NAME).value).toBe(guest.name);
    expect(field(CONTACT).value).toBe(guest.contact);
    expect(field(NOTE).value).toBe(guest.note);
  });
});

describe('Review Booking: structure', () => {
  it('has no form element, so Enter does not submit', async () => {
    await render();
    expect(container.querySelector('form')).toBeNull();
  });
});
