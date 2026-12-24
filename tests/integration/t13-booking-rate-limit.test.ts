import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  futureIsoRange,
  storeSlip,
} from './helpers/fixtures';
import {
  BOOKING_RATE_LIMIT_MESSAGE,
  createFreeBooking,
  createPaidBooking,
} from '../../src/services/bookingsService';

const LIMIT = 10;

describe('T13 (#26): booking creation rate limit', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const studioIds: string[] = [];

  let hostUser: TestUserContext;
  let adminUser: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let guestC: TestUserContext;
  let freeListingId = '';
  let freeSessionId = '';
  let freeSessionIds: string[] = [];
  let paidSessionId = '';

  async function seatsBooked(sessionId: string) {
    const { data } = await adminClient
      .from('sessions')
      .select('booked_seats')
      .eq('id', sessionId)
      .single();
    return data?.booked_seats;
  }

  async function freeSeatsBooked() {
    let total = 0;
    for (const id of freeSessionIds) total += (await seatsBooked(id)) ?? 0;
    return total;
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

  // A Guest has one live free Booking per Session, so each Booking needs its own Session.
  async function bookFree(guest: TestUserContext, times: number) {
    for (let i = 0; i < times; i += 1) {
      freeSessionId = await createSession(hostUser.client, freeListingId, {
        ...futureIsoRange(3),
        capacity: 100,
      });
      freeSessionIds.push(freeSessionId);
      const { booking, error } = await createFreeBooking(
        freeParams(),
        guest.client,
      );
      expect(error).toBeNull();
      expect(booking).not.toBeNull();
    }
  }

  beforeAll(async () => {
    adminUser = await registry.createUser({
      label: 't13-admin',
      isAdmin: true,
    });
  });

  beforeEach(async () => {
    [hostUser, guestA, guestB, guestC] = await Promise.all([
      registry.createUser({ label: 't13-host' }),
      registry.createUser({ label: 't13-guest-a' }),
      registry.createUser({ label: 't13-guest-b' }),
      registry.createUser({ label: 't13-guest-c' }),
    ]);

    const studioId = await createStudio(hostUser, { approvedBy: adminUser });
    studioIds.push(studioId);
    const freeListing = await createListing(hostUser.client, studioId, {
      price: 0,
    });
    const paidListing = await createListing(hostUser.client, studioId, {
      price: 500,
    });
    freeListingId = freeListing.id;
    freeSessionIds = [];
    freeSessionId = await createSession(hostUser.client, freeListing.id, {
      ...futureIsoRange(3),
      capacity: 100,
    });
    freeSessionIds.push(freeSessionId);
    paidSessionId = await createSession(hostUser.client, paidListing.id, {
      ...futureIsoRange(4),
      capacity: 100,
    });
  });

  afterAll(async () => {
    if (studioIds.length > 0) {
      await adminClient.from('bookings').delete().in('studio_id', studioIds);
    }
    await registry.cleanupAll();
  });

  it('rejects the 11th booking in 10 minutes and creates nothing', async () => {
    await bookFree(guestA, LIMIT);
    expect(await bookingCount(guestA.id)).toBe(LIMIT);
    expect(await freeSeatsBooked()).toBe(LIMIT);

    const blocked = await createFreeBooking(freeParams(), guestA.client);
    expect(blocked.booking).toBeNull();
    expect(blocked.error).toBe(BOOKING_RATE_LIMIT_MESSAGE);
    expect(await bookingCount(guestA.id)).toBe(LIMIT);
    expect(await freeSeatsBooked()).toBe(LIMIT);
  });

  it('answers the 11th raw create_free_booking call with PT429 rate_limited', async () => {
    await bookFree(guestA, LIMIT);

    const raw = await guestA.client.rpc('create_free_booking', {
      p_session_id: freeSessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Rate Limit Guest',
      p_guest_contact: '081-555-0100',
    });
    expect(raw.error?.code).toBe('PT429');
    expect(raw.error?.message).toBe('rate_limited');
  });

  it('leaves other users alone when one user hits the limit', async () => {
    await bookFree(guestA, LIMIT);

    const other = await createFreeBooking(freeParams(), guestB.client);
    expect(other.error).toBeNull();
    expect(other.booking).not.toBeNull();
  });

  describe('free and paid bookings count together', () => {
    const paidParams = async () => ({
      sessionId: paidSessionId,
      adults: 1,
      youths: 0,
      guestName: 'Rate Limit Guest',
      guestContact: '081-555-0100',
      transferSlipPath: await storeSlip(guestC),
    });

    async function fillToLimitWithOnePaid() {
      await bookFree(guestC, LIMIT - 1);
      const paid = await createPaidBooking(await paidParams(), {
        client: guestC.client,
        notifier: null,
      });
      expect(paid.error).toBeNull();
      expect(paid.booking).not.toBeNull();
    }

    it('blocks the paid RPC at the limit', async () => {
      await fillToLimitWithOnePaid();

      const seatsBefore = await seatsBooked(paidSessionId);
      const blockedPaid = await createPaidBooking(await paidParams(), {
        client: guestC.client,
        notifier: null,
      });
      expect(blockedPaid.booking).toBeNull();
      expect(blockedPaid.error).toBe(BOOKING_RATE_LIMIT_MESSAGE);
      expect(await seatsBooked(paidSessionId)).toBe(seatsBefore);
    });

    it('blocks the free RPC at the limit', async () => {
      await fillToLimitWithOnePaid();

      const blockedFree = await createFreeBooking(freeParams(), guestC.client);
      expect(blockedFree.error).toBe(BOOKING_RATE_LIMIT_MESSAGE);
      expect(await bookingCount(guestC.id)).toBe(LIMIT);
    });
  });
});
