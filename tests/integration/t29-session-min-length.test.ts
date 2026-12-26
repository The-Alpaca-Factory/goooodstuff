import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFreeBooking } from '../../src/services/bookingsService';
import {
  createListingWithSessions,
  updateListingWithSessions,
  type HostListingInput,
} from '../../src/services/hostListingsService';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  sessionRow,
  uniqueSuffix,
} from './helpers/fixtures';
import { hostCancelSession } from './helpers/cancelSession';

const MINUTE_MS = 60_000;
const TOO_SHORT = 'A Session must last at least 30 minutes';

describe('T29 (#737): a Session lasts at least 30 minutes', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let guest: TestUserContext;
  let studioId = '';
  let listingId = '';

  beforeAll(async () => {
    host = await registry.createUser({ label: 't29-host' });
    guest = await registry.createUser({ label: 't29-guest' });
    studioId = await createStudio(host);
    listingId = (await createListing(host.client, studioId)).id;
  });

  afterAll(async () => {
    await admin.from('bookings').delete().eq('studio_id', studioId);
    await registry.cleanupAll();
  });

  const range = (minutes: number, hoursAhead = 48) => {
    const start = Date.now() + hoursAhead * 60 * MINUTE_MS;
    return {
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + minutes * MINUTE_MS).toISOString(),
    };
  };

  async function read(sessionId: string) {
    const { data, error } = await admin
      .from('sessions')
      .select('starts_at, ends_at, capacity, status')
      .eq('id', sessionId)
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  // A Session from before the rule: only the service role can still write one
  async function oldShortSession() {
    const { data, error } = await admin
      .from('sessions')
      .insert(sessionRow(listingId, { ...range(5, 1), capacity: 4 }))
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    return data.id as string;
  }

  it('refuses a new Session of 29 minutes and takes one of exactly 30', async () => {
    const short = await host.client
      .from('sessions')
      .insert(sessionRow(listingId, range(29)));
    expect(short.error?.message).toBe(TOO_SHORT);

    await createSession(host.client, listingId, range(30));
  });

  it('refuses host_update_session that makes a Session shorter than 30 minutes', async () => {
    const times = range(60);
    const sessionId = await createSession(host.client, listingId, times);
    const before = await read(sessionId);
    const endAfter = (minutes: number) =>
      host.client.rpc('host_update_session', {
        p_session_id: sessionId,
        p_capacity: 6,
        p_ends_at: new Date(
          Date.parse(times.starts_at) + minutes * MINUTE_MS,
        ).toISOString(),
      });

    expect((await endAfter(29)).error?.message).toBe(TOO_SHORT);
    expect(await read(sessionId)).toEqual(before);
    expect((await endAfter(30)).error).toBeNull();
  });

  it('keeps an old shorter Session working for Bookings, check-in, Capacity, Mark as Full and cancellation', async () => {
    const sessionId = await oldShortSession();
    const times = await read(sessionId);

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
    const { data: booking } = await admin
      .from('bookings')
      .select('id')
      .eq('session_id', sessionId)
      .single();
    const checkIn = await host.client.rpc('host_check_in_booking', {
      p_booking_id: booking!.id,
    });
    expect(checkIn.error).toBeNull();

    // The Listing form sends both times again on every save
    const capacity = await host.client.rpc('host_update_session', {
      p_session_id: sessionId,
      p_capacity: 9,
      p_starts_at: times.starts_at,
      p_ends_at: times.ends_at,
    });
    expect(capacity.error).toBeNull();
    for (const full of [true, false]) {
      const mark = await host.client.rpc('host_set_session_full', {
        p_session_id: sessionId,
        p_marked_full: full,
      });
      expect(mark.error).toBeNull();
    }
    const cancelled = await hostCancelSession(sessionId, 'Rain', host.client);
    expect(cancelled.error).toBeNull();
    expect(await read(sessionId)).toMatchObject({
      capacity: 9,
      status: 'cancelled',
    });
  });

  function listingInput(title: string, minutes: number): HostListingInput {
    const times = range(minutes);
    return {
      ownerId: host.id,
      title,
      category: 'Craft',
      neighborhood: 'Ari',
      meetingPoint: 'Soi Ari 4',
      price: 0,
      durationHours: 2,
      maxGroupSize: 6,
      cancellationPolicy: 'free_24h',
      images: [],
      about: { intro: '', steps: [], included: [], goodToKnow: [] },
      status: 'paused',
      sessions: [
        { startsAt: times.starts_at, endsAt: times.ends_at, capacity: 6 },
      ],
    };
  }

  // A rollback also leaves no row, so the test records the insert itself
  function watchListingInserts() {
    const inserts: unknown[] = [];
    const client = new Proxy(host.client, {
      get(target, prop) {
        if (prop !== 'from') {
          const value = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        }
        return (table: string) => {
          const query = target.from(table);
          if (table === 'listings') {
            const insert = query.insert.bind(query);
            query.insert = ((...args: Parameters<typeof insert>) => {
              inserts.push(args[0]);
              return insert(...args);
            }) as typeof query.insert;
          }
          return query;
        };
      },
    });
    return { client, inserts };
  }

  it('refuses a new Listing with a short Session before it writes the Listing', async () => {
    const { client, inserts } = watchListingInserts();
    const saved = await createListingWithSessions(
      listingInput(`Short ${uniqueSuffix()}`, 29),
      { client },
    );
    expect(saved.error).toBe(TOO_SHORT);
    expect(inserts).toEqual([]);
  });

  it('refuses an edit with a short new Session before it writes the Listing', async () => {
    const draft = await createListing(host.client, studioId, {
      status: 'paused',
    });
    const saved = await updateListingWithSessions(
      draft.id,
      listingInput('Changed title', 29),
      { client: host.client },
    );
    expect(saved.error).toBe(TOO_SHORT);
    const { data } = await admin
      .from('listings')
      .select('title')
      .eq('id', draft.id)
      .single();
    expect(data?.title).toBe('Integration listing');
  });
});
