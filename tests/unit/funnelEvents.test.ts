import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAnalytics,
  type AnalyticsClient,
} from '../../src/services/analytics';
import {
  createFunnelEvents,
  withFunnelEvents,
} from '../../src/services/funnelEvents';
import { InMemoryBookingActions } from './fakes/inMemoryBookingActions';
import { MemoryStorage } from './fakes/memoryStorage';

const flush = () => new Promise((r) => setTimeout(r, 0));

function recordingAnalytics(consented: boolean) {
  const log: string[] = [];
  const client = {
    capture: vi.fn((event: string) => log.push(`capture:${event}`)),
    identify: vi.fn((id: string) => log.push(`identify:${id}`)),
    reset: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    captureException: vi.fn(),
    get_property: vi.fn(),
    get_distinct_id: vi.fn(() => ''),
  } satisfies AnalyticsClient;
  const analytics = createAnalytics({
    storedUserId: () => null,
    key: 'phc_test',
    isWebdriver: false,
    origin: 'https://x.dev',
    load: async () => client,
  });
  analytics.setConsent(consented);
  return { analytics, client, log };
}

const params = {
  sessionId: 's1',
  adults: 1,
  youths: 0,
  guestName: 'Nok',
  guestContact: '0812345678',
};

let storage: Storage;
beforeEach(() => {
  storage = new MemoryStorage();
});

function setup(consented = true) {
  const rec = recordingAnalytics(consented);
  const events = createFunnelEvents(rec.analytics.track, storage);
  const fake = new InMemoryBookingActions({
    sessions: [{ id: 's1', capacity: 5, unitPrice: 300 }],
  });
  return { ...rec, events, fake, actions: withFunnelEvents(fake, events) };
}

describe('booking_confirmed from a Free Booking', () => {
  it('is sent once with the Guest distinct id', async () => {
    const { analytics, actions, log } = setup();
    analytics.identify('guest-1');
    await flush();
    const res = await actions.createFree(params);
    await flush();
    expect(res.booking?.status).toBe('confirmed');
    expect(log).toEqual(['identify:guest-1', 'capture:booking_confirmed']);
  });

  it('is not sent again when a repeat request returns the same Booking', async () => {
    const { fake, events, log, analytics } = setup();
    analytics.identify('guest-1');
    // Like the real RPC (#480), a repeat request returns the existing Booking
    let existing: Awaited<ReturnType<typeof fake.createFree>> | null = null;
    const repeating = withFunnelEvents(
      {
        createFree: async (p) => (existing ??= await fake.createFree(p)),
        createPaid: (i) => fake.createPaid(i),
        cancel: (id) => fake.cancel(id),
        checkIn: (id) => fake.checkIn(id),
        addWalkIn: (p) => fake.addWalkIn(p),
      },
      events,
    );
    const first = await repeating.createFree(params);
    const second = await repeating.createFree(params);
    await flush();
    expect(second.booking?.id).toBe(first.booking?.id);
    expect(log.filter((l) => l === 'capture:booking_confirmed')).toHaveLength(
      1,
    );
  });

  it('is not sent when the Booking failed', async () => {
    const { actions, log } = setup();
    await actions.createFree({ ...params, adults: 9 });
    await flush();
    expect(log).toEqual([]);
  });
});

describe('booking_confirmed after a Slip Check pass', () => {
  it('is sent once when this device sees a pending Booking turn Confirmed', async () => {
    const { analytics, actions, events, log } = setup();
    analytics.identify('guest-1');
    const paid = await actions.createPaid({
      ...params,
      slip: { blob: new Blob(['x']), filename: 'slip.png' },
    } as never);
    const id = paid.booking!.id;
    expect(paid.booking?.status).toBe('pending_verification');
    events.bookingSeen({ id, status: 'pending_verification' });
    events.bookingSeen({ id, status: 'confirmed' });
    events.bookingSeen({ id, status: 'confirmed' });
    await flush();
    expect(log).toEqual(['identify:guest-1', 'capture:booking_confirmed']);
  });

  it('does not report a Booking first seen as Confirmed', async () => {
    const { events, log } = setup();
    events.bookingSeen({ id: 'old', status: 'confirmed' });
    await flush();
    expect(log).toEqual([]);
  });

  it('keeps the memory in its own storage key', () => {
    const { events } = setup();
    events.bookingSeen({ id: 'b', status: 'pending_verification' });
    expect(storage.getItem('goooodstuff_funnel_v1')).toContain('"b"');
    expect(storage.getItem('goooodstuff_poc_v1')).toBeNull();
  });
});

describe('funnel memory', () => {
  it('falls back to empty when the stored value is corrupt', async () => {
    storage.setItem('goooodstuff_funnel_v1', '{not json');
    const { events, log } = setup();
    events.bookingSeen({ id: 'b', status: 'pending_verification' });
    events.bookingSeen({ id: 'b', status: 'confirmed' });
    await flush();
    expect(log).toEqual(['capture:booking_confirmed']);
  });
});

describe('consent', () => {
  it('sends no event without consent', async () => {
    const { actions, events, fake, log, client } = setup(false);
    const free = await actions.createFree(params);
    events.bookingSeen({ id: 'p', status: 'pending_verification' });
    events.bookingSeen({ id: 'p', status: 'confirmed' });
    await actions.cancel(free.booking!.id);
    await flush();
    expect(fake.bookings.size).toBe(1);
    expect(client.capture).not.toHaveBeenCalled();
    expect(log).toEqual([]);
  });
});

describe('booking_cancelled', () => {
  it('is sent once, from the Booking actions, for a successful cancel only', async () => {
    const { actions, log } = setup();
    const free = await actions.createFree(params);
    await actions.cancel(free.booking!.id);
    await actions.cancel(free.booking!.id);
    await flush();
    expect(log.filter((l) => l === 'capture:booking_cancelled')).toHaveLength(
      1,
    );
  });
});
