// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import {
  useAppStore,
  type AppStoreContextValue,
} from '../../src/store/appStore';
import { AuthFake } from './fakes/authFake';
import type { AuthFakeValue as AuthContextValue } from './fakes/authFake';
import { ToastProvider } from '../../src/store/ToastContext';
import { InMemoryBookingActions } from './fakes/inMemoryBookingActions';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const auth = {
  isSupabaseConfigured: false,
  authLoading: false,
  session: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
} as unknown as AuthContextValue;

const guest = { guestName: 'Nok', guestContact: '0812345678' };
const slip = { blob: new Blob(['x']), filename: 'slip.jpg' };

let root: Root;
let store: AppStoreContextValue;
let fake: InMemoryBookingActions;

function Reader() {
  store = useAppStore();
  return null;
}

beforeEach(() => {
  window.localStorage.clear();
  fake = new InMemoryBookingActions({
    sessions: [
      { id: 's1', capacity: 3, unitPrice: 900, youthPrice: 450 },
      {
        id: 'soon',
        capacity: 5,
        unitPrice: 900,
        startsAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      },
    ],
  });
  root = createRoot(document.createElement('div'));
  act(() => {
    root.render(
      createElement(
        AuthFake,
        { value: auth },
        createElement(
          ToastProvider,
          null,
          createElement(
            AppStoreProvider,
            { bookingActions: fake },
            createElement(Reader),
          ),
        ),
      ),
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
});

describe('store booking actions', () => {
  it('exposes the injected Booking actions', () => {
    expect(store.bookingActions).toBe(fake);
  });

  it('creates a free Booking as Confirmed and takes its Seats', async () => {
    const { booking, error } = await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 2,
      youths: 0,
      ...guest,
    });
    expect(error).toBeNull();
    expect(booking?.status).toBe('confirmed');
    expect(fake.remainingSeats('s1')).toBe(1);
  });

  it('rejects a Booking that would exceed Capacity', async () => {
    const res = await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 4,
      youths: 0,
      ...guest,
    });
    expect(res.booking).toBeNull();
    expect(res.error).toBe('Not enough seats remaining');
    expect(fake.remainingSeats('s1')).toBe(3);
  });

  it('rejects a Booking on a full Session', async () => {
    await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 3,
      youths: 0,
      ...guest,
    });
    const res = await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 1,
      youths: 0,
      ...guest,
    });
    expect(res.booking).toBeNull();
    expect(res.error).toBe('Not enough seats remaining');
  });

  it('creates a paid Booking as Pending Verification with the Booking Total', async () => {
    const res = await store.bookingActions.createPaid({
      sessionId: 's1',
      adults: 1,
      youths: 1,
      slip,
      ...guest,
    });
    expect(res.failedAt).toBeNull();
    expect(res.booking?.status).toBe('pending_verification');
    expect(res.booking?.total).toBe(1350);
  });

  it('reports a paid Booking failure at the create step', async () => {
    const res = await store.bookingActions.createPaid({
      sessionId: 's1',
      adults: 9,
      youths: 0,
      slip,
      ...guest,
    });
    expect(res.failedAt).toBe('create');
    expect(res.booking).toBeNull();
  });

  it('cancels a free Booking and releases its Seats', async () => {
    const created = await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 2,
      youths: 0,
      ...guest,
    });
    const res = await store.bookingActions.cancel(created.booking!.id);
    expect(res.booking?.status).toBe('cancelled');
    expect(fake.remainingSeats('s1')).toBe(3);
  });

  it('moves a paid cancel to Refund Pending', async () => {
    const created = await store.bookingActions.createPaid({
      sessionId: 's1',
      adults: 1,
      youths: 0,
      slip,
      ...guest,
    });
    const res = await store.bookingActions.cancel(created.booking!.id);
    expect(res.booking?.status).toBe('cancelled_refund_pending');
  });

  it('refuses a second cancel', async () => {
    const created = await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 1,
      youths: 0,
      ...guest,
    });
    await store.bookingActions.cancel(created.booking!.id);
    const again = await store.bookingActions.cancel(created.booking!.id);
    expect(again.booking).toBeNull();
    expect(again.error).toContain('current status: cancelled');
    expect(fake.remainingSeats('s1')).toBe(3);
  });

  it('refuses to cancel inside the 24h cutoff', async () => {
    const created = await store.bookingActions.createFree({
      sessionId: 'soon',
      adults: 1,
      youths: 0,
      ...guest,
    });
    const res = await store.bookingActions.cancel(created.booking!.id);
    expect(res.booking).toBeNull();
    expect(fake.remainingSeats('soon')).toBe(4);
  });

  it('checks in a Confirmed Booking only', async () => {
    const confirmed = await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 1,
      youths: 0,
      ...guest,
    });
    const ok = await store.bookingActions.checkIn(confirmed.booking!.id);
    expect(ok.booking?.status).toBe('checked_in');
    expect(ok.booking?.checked_in_at).not.toBeNull();

    const twice = await store.bookingActions.checkIn(confirmed.booking!.id);
    expect(twice.booking).toBeNull();
  });

  it('refuses to check in a Pending Verification Booking', async () => {
    const pending = await store.bookingActions.createPaid({
      sessionId: 's1',
      adults: 1,
      youths: 0,
      slip,
      ...guest,
    });
    const res = await store.bookingActions.checkIn(pending.booking!.id);
    expect(res.booking).toBeNull();
    expect(res.error).toContain('current status: pending_verification');
  });

  it('refuses to cancel a Checked In Booking', async () => {
    const created = await store.bookingActions.createFree({
      sessionId: 's1',
      adults: 1,
      youths: 0,
      ...guest,
    });
    await store.bookingActions.checkIn(created.booking!.id);
    const res = await store.bookingActions.cancel(created.booking!.id);
    expect(res.booking).toBeNull();
  });

  it('adds a Walk-in Guest, optionally checked in, within Capacity', async () => {
    const added = await store.bookingActions.addWalkIn({
      sessionId: 's1',
      guestName: 'Walk',
      adults: 1,
      youths: 0,
      checkInNow: true,
    });
    expect(added.booking?.status).toBe('checked_in');
    expect(added.booking?.is_walk_in).toBe(true);

    const full = await store.bookingActions.addWalkIn({
      sessionId: 's1',
      guestName: 'Too many',
      adults: 3,
      youths: 0,
    });
    expect(full.booking).toBeNull();
    expect(fake.remainingSeats('s1')).toBe(2);
  });
});
