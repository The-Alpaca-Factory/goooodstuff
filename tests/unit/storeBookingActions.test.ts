// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import {
  useAppStore,
  type AppStoreContextValue,
} from '../../src/store/appStore';
import { AuthContext, type AuthContextValue } from '../../src/store/auth';
import { ToastProvider } from '../../src/store/ToastContext';
import type { CreateBookingInput } from '../../src/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'goooodstuff_poc_v1';

const auth = {
  isSupabaseConfigured: false,
  authLoading: false,
  session: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
} as unknown as AuthContextValue;

const input: CreateBookingInput = {
  activitySlug: 'pottery-ari',
  activityTitle: 'Pottery in Ari',
  activityImage: '',
  category: 'Craft',
  neighborhood: 'Ari',
  meetingPoint: 'Studio',
  hostName: 'Host',
  date: '2026-12-20',
  time: '10:00',
  durationLabel: '2 hrs',
  adults: 2,
  youths: 0,
  unitAdultPrice: 500,
  unitYouthPrice: 400,
  totalPrice: 1000,
  paymentMethod: 'promptpay',
};

let root: Root;
let store: AppStoreContextValue;

function Reader() {
  store = useAppStore();
  return null;
}

function mount() {
  root = createRoot(document.createElement('div'));
  act(() => {
    root.render(
      createElement(
        AuthContext.Provider,
        { value: auth },
        createElement(
          ToastProvider,
          null,
          createElement(AppStoreProvider, null, createElement(Reader)),
        ),
      ),
    );
  });
}

function saved() {
  return JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
}

function create(data: Partial<CreateBookingInput> = {}) {
  let id = '';
  act(() => {
    id = store.createBooking({ ...input, ...data }).id;
  });
  return id;
}

beforeEach(() => {
  window.localStorage.clear();
  mount();
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
});

describe('toggleSave', () => {
  it('saves a slug', () => {
    act(() => store.toggleSave('a'));
    expect(store.savedSlugs).toEqual(['a']);
    expect(saved().savedSlugs).toEqual(['a']);
  });

  it('unsaves only that slug', () => {
    act(() => root.unmount());
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ savedSlugs: ['a', 'b', 'c'] }),
    );
    mount();
    act(() => store.toggleSave('b'));
    expect(store.savedSlugs).toEqual(['a', 'c']);
    expect(saved().savedSlugs).toEqual(['a', 'c']);
  });

  it('saves then unsaves the same slug in one mount', () => {
    act(() => store.toggleSave('a'));
    act(() => store.toggleSave('a'));
    expect(store.savedSlugs).toEqual([]);
    expect(saved().savedSlugs).toEqual([]);
  });

  it('keeps the saved list after a remount on the same localStorage', () => {
    act(() => {
      store.toggleSave('a');
      store.toggleSave('b');
    });
    act(() => root.unmount());
    mount();
    expect(store.savedSlugs).toEqual(['a', 'b']);
    expect(saved().savedSlugs).toEqual(['a', 'b']);
  });
});

describe('createBooking guest name', () => {
  it('uses the given name, trimmed', () => {
    act(() => store.updateProfile({ name: 'Nok' }));
    create({ guestName: '  Mali  ' });
    expect(store.bookings[0].guestName).toBe('Mali');
    expect(saved().bookings[0].guestName).toBe('Mali');
  });

  it('falls back to the profile name', () => {
    act(() => store.updateProfile({ name: 'Nok' }));
    create({ guestName: '   ' });
    expect(store.bookings[0].guestName).toBe('Nok');
    expect(saved().bookings[0].guestName).toBe('Nok');
  });

  it("falls back to 'Guest'", () => {
    act(() => store.updateProfile({ name: '' }));
    create();
    expect(store.bookings[0].guestName).toBe('Guest');
    expect(saved().bookings[0].guestName).toBe('Guest');
  });

  it('puts the new booking first', () => {
    const first = create({ guestName: 'One' });
    const second = create({ guestName: 'Two' });
    expect(store.bookings.map((b) => b.id)).toEqual([second, first]);
    expect(saved().bookings.map((b: { id: string }) => b.id)).toEqual([
      second,
      first,
    ]);
  });
});

describe('cancelBooking and checkInBooking', () => {
  it('cancels the matching booking only', () => {
    const a = create({ guestName: 'A' });
    const b = create({ guestName: 'B' });
    act(() => store.cancelBooking(a));
    const byId = (list: { id: string; status: string }[], id: string) =>
      list.find((x) => x.id === id)?.status;
    expect(byId(store.bookings, a)).toBe('cancelled');
    expect(byId(store.bookings, b)).toBe('upcoming');
    expect(byId(saved().bookings, a)).toBe('cancelled');
    expect(byId(saved().bookings, b)).toBe('upcoming');
  });

  it('checks in the matching booking only, at the fixed time', () => {
    const a = create({ guestName: 'A' });
    const b = create({ guestName: 'B' });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T03:00:00.000Z'));
    act(() => store.checkInBooking(a));
    for (const list of [store.bookings, saved().bookings]) {
      const x = list.find((i: { id: string }) => i.id === a);
      const y = list.find((i: { id: string }) => i.id === b);
      expect(x).toMatchObject({
        status: 'completed',
        checkedIn: true,
        checkedInAt: '2026-12-20T03:00:00.000Z',
      });
      expect(y).toMatchObject({ status: 'upcoming', checkedIn: false });
      expect(y.checkedInAt).toBeUndefined();
    }
  });

  it('leaves bookings unchanged for an unknown id', () => {
    create({ guestName: 'A' });
    const before = JSON.stringify(store.bookings);
    const rawBefore = JSON.stringify(saved().bookings);
    act(() => store.cancelBooking('nope'));
    act(() => store.checkInBooking('nope'));
    expect(JSON.stringify(store.bookings)).toBe(before);
    expect(JSON.stringify(saved().bookings)).toBe(rawBefore);
  });
});
