import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFreeBooking } from '../../src/services/bookingsService';
import {
  updateListingWithSessions,
  type HostListingInput,
} from '../../src/services/hostListingsService';
import { extractBangkokDateAndTime } from '../../shared/data/listings';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  futureSessionRange,
} from './helpers/fixtures';
import { hostCancelSession } from './helpers/cancelSession';

const PAST = {
  p_starts_at: '2020-01-01T03:00:00Z',
  p_ends_at: '2020-01-01T05:00:00Z',
};

describe('T28 (#289): Session time and status rules', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let guest: TestUserContext;
  let studioId = '';
  let listingId = '';
  let dayOffset = 2;

  beforeAll(async () => {
    host = await registry.createUser({ label: 't28-host' });
    studioId = await createStudio(host);
    listingId = (await createListing(host.client, studioId)).id;
  });

  // A fresh Guest per test stays under the Booking rate limit
  beforeEach(async () => {
    guest = await registry.createUser({ label: 't28-guest' });
  });

  afterAll(async () => {
    await admin.from('bookings').delete().eq('studio_id', studioId);
    await registry.cleanupAll();
  });

  function newSession(listing = listingId, hours = 2) {
    dayOffset += 1;
    const { startsAt, endsAt } = futureSessionRange(dayOffset, 0, hours);
    return createSession(host.client, listing, {
      starts_at: startsAt,
      ends_at: endsAt,
      capacity: 6,
    });
  }

  async function read(sessionId: string) {
    const { data, error } = await admin
      .from('sessions')
      .select('starts_at, ends_at, capacity, status')
      .eq('id', sessionId)
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  async function book(sessionId: string) {
    const booked = await createFreeBooking(
      {
        sessionId,
        adults: 1,
        youths: 0,
        guestName: 'Guest',
        guestContact: '081-555-0100',
      },
      guest.client,
      null,
    );
    expect(booked.error).toBeNull();
  }

  function update(
    sessionId: string,
    args: {
      p_capacity?: number;
      p_starts_at?: string;
      p_ends_at?: string;
      p_status?: string;
    },
  ) {
    return host.client.rpc('host_update_session', {
      p_session_id: sessionId,
      p_capacity: 6,
      ...args,
    });
  }

  it('closes the fake review path: a booked Session cannot move into the past', async () => {
    const sessionId = await newSession();
    await book(sessionId);
    const before = await read(sessionId);

    expect((await update(sessionId, PAST)).error?.message).toBe(
      'Cannot change the time of a Session with booked seats',
    );
    expect(await read(sessionId)).toEqual(before);

    const review = await guest.client.rpc('submit_listing_review', {
      p_listing_id: listingId,
      p_rating: 5,
      p_comment: 'Fake',
    });
    expect(review.error).not.toBeNull();
  });

  it('refuses any new start or end time for a booked Session', async () => {
    const sessionId = await newSession();
    await book(sessionId);
    const later = futureSessionRange(90);

    for (const args of [
      { p_starts_at: later.startsAt, p_ends_at: later.endsAt },
      { p_ends_at: later.endsAt },
      { p_starts_at: new Date().toISOString() },
    ]) {
      expect((await update(sessionId, args)).error?.message).toBe(
        'Cannot change the time of a Session with booked seats',
      );
    }
  });

  it('takes a Capacity change with the same times for a booked Session', async () => {
    const sessionId = await newSession();
    await book(sessionId);
    const { starts_at, ends_at } = await read(sessionId);

    const { error } = await update(sessionId, {
      p_capacity: 9,
      // The same instants in the form that the browser sends
      p_starts_at: new Date(starts_at).toISOString(),
      p_ends_at: new Date(ends_at).toISOString(),
    });
    expect(error).toBeNull();
    expect((await read(sessionId)).capacity).toBe(9);
  });

  it('closes the review path through a cancelled Session with a Checked In Booking', async () => {
    const listing = await createListing(host.client, studioId);
    // Check-in opens 12 hours before the start
    const start = Date.now() + 2 * 3_600_000;
    const sessionId = await createSession(host.client, listing.id, {
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + 2 * 3_600_000).toISOString(),
      capacity: 6,
    });
    await book(sessionId);
    const { data: booking } = await admin
      .from('bookings')
      .select('id')
      .eq('session_id', sessionId)
      .single();
    const checkedIn = await host.client.rpc('host_check_in_booking', {
      p_booking_id: booking!.id,
    });
    expect(checkedIn.error).toBeNull();
    const cancelled = await hostCancelSession(sessionId, 'Rain', host.client);
    expect(cancelled.error).toBeNull();
    const before = await read(sessionId);

    // Only the start moves: the end stays ahead, so the past-end rule does not apply
    const moved = await update(sessionId, { p_starts_at: PAST.p_starts_at });
    const review = await guest.client.rpc('submit_listing_review', {
      p_listing_id: listing.id,
      p_rating: 5,
      p_comment: 'Fake',
    });

    expect(review.error).not.toBeNull();
    expect(moved.error?.message).toBe(
      'Cannot change the time of a Cancelled Session',
    );
    expect(await read(sessionId)).toEqual(before);
  });

  // Only old or hand-made data has a live Booking on a Session with no booked Seats
  it.each(['confirmed', 'pending_verification', 'checked_in'])(
    'keeps the times of a Session with a %s Booking and no booked Seats',
    async (status) => {
      const sessionId = await newSession();
      await book(sessionId);
      await admin
        .from('bookings')
        .update({ status })
        .eq('session_id', sessionId);
      await admin
        .from('sessions')
        .update({ booked_seats: 0 })
        .eq('id', sessionId);
      const later = futureSessionRange(90);

      const { error } = await update(sessionId, {
        p_starts_at: later.startsAt,
        p_ends_at: later.endsAt,
      });
      expect(error?.message).toBe(
        'Cannot change the time of a Session with booked seats',
      );
    },
  );

  it('moves the start of an upcoming Session with no booked Seats', async () => {
    const sessionId = await newSession();
    const later = futureSessionRange(91);

    const { error } = await update(sessionId, {
      p_starts_at: later.startsAt,
      p_ends_at: later.endsAt,
    });

    expect(error).toBeNull();
    const after = await read(sessionId);
    expect(Date.parse(after.starts_at)).toBe(Date.parse(later.startsAt));
    expect(Date.parse(after.ends_at)).toBe(Date.parse(later.endsAt));
  });

  it('refuses an end time in the past for a Session with no booked Seats', async () => {
    const sessionId = await newSession();
    const before = await read(sessionId);

    for (const args of [
      PAST,
      {
        p_starts_at: PAST.p_starts_at,
        p_ends_at: new Date(Date.now() - 1000).toISOString(),
      },
    ]) {
      expect((await update(sessionId, args)).error?.message).toBe(
        'A Session cannot be moved to end in the past',
      );
    }
    expect(await read(sessionId)).toEqual(before);
  });

  it('takes the stored times again for a Session that has ended', async () => {
    const sessionId = await createSession(host.client, listingId, {
      starts_at: PAST.p_starts_at,
      ends_at: PAST.p_ends_at,
      capacity: 6,
    });

    expect((await update(sessionId, { ...PAST, p_capacity: 7 })).error).toBe(
      null,
    );
  });

  it.each(['open', 'full', 'cancelled', undefined])(
    'keeps a Cancelled Session Cancelled for the status %s',
    async (status) => {
      const sessionId = await newSession();
      expect(
        (await update(sessionId, { p_status: 'cancelled' })).error,
      ).toBeNull();

      expect((await update(sessionId, { p_status: status })).error).toBeNull();
      expect((await read(sessionId)).status).toBe('cancelled');
    },
  );

  it('refuses an unknown status', async () => {
    const sessionId = await newSession();

    for (const status of ['done', '', 'Open']) {
      expect(
        (await update(sessionId, { p_status: status })).error?.message,
      ).toBe('Unknown Session status');
    }
    expect((await read(sessionId)).status).toBe('open');
  });

  describe('Save Changes on the Listing form', () => {
    async function listingWithSessions() {
      const listing = await createListing(host.client, studioId);
      const booked = await newSession(listing.id);
      const empty = await newSession(listing.id);
      await book(booked);
      const before = { booked: await read(booked), empty: await read(empty) };
      const at = [before.booked, before.empty].map((s) =>
        extractBangkokDateAndTime(s.starts_at),
      );
      const input: HostListingInput = {
        ownerId: host.id,
        slug: listing.slug,
        title: 'Renamed',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4',
        price: 0,
        durationHours: 4,
        maxGroupSize: 8,
        cancellationPolicy: 'free_24h',
        images: [{ url: 'https://example.com/cover.png', alt: 'Cover' }],
        about: { intro: 'Jam.', steps: [], included: [], goodToKnow: [] },
        status: 'published',
        slots: Object.fromEntries(at.map((s) => [s.dateIso, [s.time]])),
        loadedSessions: [
          { id: booked, startsAt: before.booked.starts_at },
          { id: empty, startsAt: before.empty.starts_at },
        ],
      };
      return { id: listing.id, booked, empty, before, input };
    }

    const hoursOf = (s: { starts_at: string; ends_at: string }) =>
      (Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 3_600_000;

    it('saves a new duration and keeps the times of the booked Session', async () => {
      const { id, booked, empty, before, input } = await listingWithSessions();

      const saved = await updateListingWithSessions(id, input, {
        client: host.client,
      });

      expect(saved.error).toBeNull();
      expect(saved.listing?.title).toBe('Renamed');
      expect(await read(booked)).toEqual({ ...before.booked, capacity: 8 });
      const after = await read(empty);
      expect(after.capacity).toBe(8);
      expect(hoursOf(after)).toBe(4);
    });

    it('saves when a Guest books between the read and the update', async () => {
      const { id, empty, before, input } = await listingWithSessions();
      let raced = false;
      const racing = new Proxy(host.client, {
        get(target, key) {
          if (key === 'rpc') {
            return async (name: string, args: object) => {
              if (name === 'host_update_session' && !raced && args) {
                const { p_session_id } = args as { p_session_id: string };
                if (p_session_id === empty) {
                  raced = true;
                  await book(empty);
                }
              }
              return target.rpc(name, args);
            };
          }
          const value = Reflect.get(target, key);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      const saved = await updateListingWithSessions(id, input, {
        client: racing,
      });

      expect(raced).toBe(true);
      expect(saved.error).toBeNull();
      expect(await read(empty)).toEqual({ ...before.empty, capacity: 8 });
    });
  });
});
