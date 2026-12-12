import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  BOOKING_RATE_LIMIT_MESSAGE,
  createFreeBooking,
  createPaidBooking,
} from '../../src/services/bookingsService';

const LIMIT = 10;

function futureIsoRange(daysAhead: number) {
  const start = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return { starts_at: start.toISOString(), ends_at: end.toISOString() };
}

describe('T13 (#26): booking creation rate limit', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = crypto.randomBytes(4).toString('hex');

  let hostUser: TestUserContext;
  let adminUser: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let guestC: TestUserContext;
  let studioId = '';
  let freeSessionId = '';
  let paidSessionId = '';

  async function seatsBooked(sessionId: string) {
    const { data } = await adminClient
      .from('sessions')
      .select('booked_seats')
      .eq('id', sessionId)
      .single();
    return data?.booked_seats;
  }

  async function bookingCount(userId: string) {
    const { count } = await adminClient
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('guest_user_id', userId);
    return count;
  }

  const freeParams = () => ({
    sessionId: freeSessionId,
    adults: 1,
    youths: 0,
    guestName: 'Rate Limit Guest',
    guestContact: '081-555-0100',
  });

  beforeAll(async () => {
    hostUser = await registry.createUser({ label: 't13-host' });
    adminUser = await registry.createUser({
      label: 't13-admin',
      isAdmin: true,
    });
    guestA = await registry.createUser({ label: 't13-guest-a' });
    guestB = await registry.createUser({ label: 't13-guest-b' });
    guestC = await registry.createUser({ label: 't13-guest-c' });

    const { data: studio, error: studioErr } = await hostUser.client
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: 'Rate Limit Studio',
        bio: 'Studio for the booking rate limit test.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();
    if (studioErr || !studio) {
      throw new Error(`Setup studio failed: ${studioErr?.message}`);
    }
    studioId = studio.id;

    const { error: approveErr } = await adminUser.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', studioId);
    if (approveErr) throw new Error(`Approve failed: ${approveErr.message}`);

    const baseListing = {
      studio_id: studioId,
      category: 'Craft',
      neighborhood: 'Ari',
      meeting_point: 'Soi Ari 4',
      duration_hours: 2,
      max_group_size: 6,
      cancellation_policy: 'free_24h',
      status: 'published',
    };
    const { data: listings, error: listingsErr } = await hostUser.client
      .from('listings')
      .insert([
        {
          ...baseListing,
          slug: `t13-${runSuffix}-free`,
          title: 'Free rate limit listing',
          tagline: 'Free listing for the rate limit test.',
          price: 0,
        },
        {
          ...baseListing,
          slug: `t13-${runSuffix}-paid`,
          title: 'Paid rate limit listing',
          tagline: 'Paid listing for the rate limit test.',
          price: 500,
          promptpay_qr_url: 'https://example.com/static-promptpay-qr.png',
        },
      ])
      .select('id, price');
    if (listingsErr || !listings || listings.length !== 2) {
      throw new Error(`Setup listings failed: ${listingsErr?.message}`);
    }
    const freeListing = listings.find((l) => l.price === 0)!;
    const paidListing = listings.find((l) => l.price !== 0)!;

    const { data: sessions, error: sessionsErr } = await hostUser.client
      .from('sessions')
      .insert([
        {
          listing_id: freeListing.id,
          ...futureIsoRange(3),
          capacity: 100,
          status: 'open',
        },
        {
          listing_id: paidListing.id,
          ...futureIsoRange(4),
          capacity: 100,
          status: 'open',
        },
      ])
      .select('id, listing_id');
    if (sessionsErr || !sessions || sessions.length !== 2) {
      throw new Error(`Setup sessions failed: ${sessionsErr?.message}`);
    }
    freeSessionId = sessions.find((s) => s.listing_id === freeListing.id)!.id;
    paidSessionId = sessions.find((s) => s.listing_id === paidListing.id)!.id;
  });

  afterAll(async () => {
    if (studioId) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }
    await registry.cleanupAll();
  });

  it('rejects the 11th booking in 10 minutes, creates nothing, and leaves other users alone', async () => {
    for (let i = 0; i < LIMIT; i += 1) {
      const { booking, error } = await createFreeBooking(
        freeParams(),
        guestA.client,
      );
      expect(error).toBeNull();
      expect(booking).not.toBeNull();
    }
    expect(await bookingCount(guestA.id)).toBe(LIMIT);
    expect(await seatsBooked(freeSessionId)).toBe(LIMIT);

    const blocked = await createFreeBooking(freeParams(), guestA.client);
    expect(blocked.booking).toBeNull();
    expect(blocked.error).toBe(BOOKING_RATE_LIMIT_MESSAGE);
    expect(await bookingCount(guestA.id)).toBe(LIMIT);
    expect(await seatsBooked(freeSessionId)).toBe(LIMIT);

    const raw = await guestA.client.rpc('create_free_booking', {
      p_session_id: freeSessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Rate Limit Guest',
      p_guest_contact: '081-555-0100',
    });
    expect(raw.error?.code).toBe('P0429');
    expect(raw.error?.message).toBe('rate_limited');

    const other = await createFreeBooking(freeParams(), guestB.client);
    expect(other.error).toBeNull();
    expect(other.booking).not.toBeNull();
  });

  it('counts free and paid bookings together and blocks both RPCs at the limit', async () => {
    for (let i = 0; i < LIMIT - 1; i += 1) {
      const { error } = await createFreeBooking(freeParams(), guestC.client);
      expect(error).toBeNull();
    }

    const paidParams = {
      sessionId: paidSessionId,
      adults: 1,
      youths: 0,
      guestName: 'Rate Limit Guest',
      guestContact: '081-555-0100',
      transferSlipPath: `${guestC.id}/slip.png`,
    };
    const paid = await createPaidBooking(paidParams, {
      client: guestC.client,
      notifier: null,
    });
    expect(paid.error).toBeNull();
    expect(paid.booking).not.toBeNull();

    const seatsBefore = await seatsBooked(paidSessionId);
    const blockedPaid = await createPaidBooking(paidParams, {
      client: guestC.client,
      notifier: null,
    });
    expect(blockedPaid.booking).toBeNull();
    expect(blockedPaid.error).toBe(BOOKING_RATE_LIMIT_MESSAGE);
    expect(await seatsBooked(paidSessionId)).toBe(seatsBefore);

    const blockedFree = await createFreeBooking(freeParams(), guestC.client);
    expect(blockedFree.error).toBe(BOOKING_RATE_LIMIT_MESSAGE);
    expect(await bookingCount(guestC.id)).toBe(LIMIT);
  });
});
