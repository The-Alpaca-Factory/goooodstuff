import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFreeBooking } from '../../src/services/bookingsService';
import { addHostWalkInGuest } from '../../src/services/hostGuestsService';
import {
  createListingWithSessions,
  fetchMyListingBySlug,
  updateListingWithSessions,
  type HostListingInput,
} from '../../src/services/hostListingsService';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  futureIsoRange,
  futureSessionRange,
  sessionRow,
  uniqueSuffix,
  storeSlip,
} from './helpers/fixtures';

const RELEASES = ['Guest cancel', 'Host reject', 'duplicate slip'] as const;

describe('T24 (#617): Sessions the Host marked Full', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let otherHost: TestUserContext;
  let guest: TestUserContext;
  let studioId = '';
  let listingId = '';
  let dayOffset = 2;

  beforeAll(async () => {
    const adminUser = await registry.createUser({
      label: 't24-admin',
      isAdmin: true,
    });
    host = await registry.createUser({ label: 't24-host' });
    otherHost = await registry.createUser({ label: 't24-other-host' });
    studioId = await createStudio(host, { approvedBy: adminUser });
    await createStudio(otherHost, { approvedBy: adminUser });
    listingId = (
      await createListing(host.client, studioId, {
        price: 500,
        promptpay_qr_url: 'https://example.com/qr.png',
        promptpay_id: '0812345678',
      })
    ).id;
  });

  // A fresh Guest per test stays under the Booking rate limit
  beforeEach(async () => {
    guest = await registry.createUser({ label: 't24-guest' });
  });

  afterAll(async () => {
    await admin.from('bookings').delete().eq('studio_id', studioId);
    await registry.cleanupAll();
  });

  function newSession(capacity: number) {
    dayOffset += 1;
    return createSession(host.client, listingId, {
      ...futureIsoRange(dayOffset, 4),
      capacity,
    });
  }

  async function read(sessionId: string) {
    const { data, error } = await admin
      .from('sessions')
      .select('status, booked_seats, host_marked_full')
      .eq('id', sessionId)
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  async function setFull(sessionId: string, full: boolean) {
    const { error } = await host.client.rpc('host_set_session_full', {
      p_session_id: sessionId,
      p_marked_full: full,
    });
    expect(error).toBeNull();
  }

  async function requestBooking(sessionId: string, seats: number) {
    return guest.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: seats,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '081-000-0000',
      p_transfer_slip_path: await storeSlip(guest),
    });
  }

  async function book(sessionId: string, seats: number): Promise<string> {
    const { data, error } = await requestBooking(sessionId, seats);
    if (error || !data) throw new Error(`booking failed: ${error?.message}`);
    return data.id;
  }

  async function release(way: (typeof RELEASES)[number], bookingId: string) {
    if (way === 'Guest cancel') {
      const { error } = await guest.client.rpc('guest_cancel_booking', {
        p_booking_id: bookingId,
      });
      expect(error).toBeNull();
    } else if (way === 'Host reject') {
      const { error } = await host.client.rpc('host_reject_booking', {
        p_booking_id: bookingId,
        p_reason: 'No payment received',
      });
      expect(error).toBeNull();
    } else {
      const verification = await admin
        .from('payment_verifications')
        .insert({
          booking_id: bookingId,
          provider: 'slip2go',
          status: 'duplicate',
          provider_ref: `T24-${uniqueSuffix()}`,
          amount: 500,
          raw_code: '200000',
        })
        .select('id')
        .single();
      expect(verification.error).toBeNull();
      const { error } = await admin.rpc('system_reject_duplicate_slip', {
        p_booking_id: bookingId,
        p_verification_id: verification.data!.id,
      });
      expect(error).toBeNull();
    }
  }

  function updateSession(
    sessionId: string,
    capacity: number,
    status?: 'open' | 'full',
  ) {
    return host.client.rpc('host_update_session', {
      p_session_id: sessionId,
      p_capacity: capacity,
      ...(status && { p_status: status }),
    });
  }

  it.each(RELEASES)('keeps a marked Session Full after a %s', async (way) => {
    const sessionId = await newSession(4);
    const bookingId = await book(sessionId, 2);
    await setFull(sessionId, true);

    await release(way, bookingId);
    expect(await read(sessionId)).toEqual({
      status: 'full',
      booked_seats: 0,
      host_marked_full: true,
    });
  });

  it.each(RELEASES)(
    'reopens an unmarked sold-out Session after a %s',
    async (way) => {
      const sessionId = await newSession(2);
      const bookingId = await book(sessionId, 2);
      expect((await read(sessionId)).status).toBe('full');

      await release(way, bookingId);
      expect(await read(sessionId)).toEqual({
        status: 'open',
        booked_seats: 0,
        host_marked_full: false,
      });
    },
  );

  it('reopens a sold-out Session on a Capacity raise only when it is unmarked', async () => {
    const unmarked = await newSession(2);
    await book(unmarked, 2);
    const marked = await newSession(2);
    await book(marked, 2);
    await setFull(marked, true);

    for (const sessionId of [unmarked, marked]) {
      expect((await updateSession(sessionId, 5)).error).toBeNull();
    }
    expect((await read(unmarked)).status).toBe('open');
    expect((await read(marked)).status).toBe('full');
  });

  it('keeps a marked sold-out Session Full, then reopens it by Seats left', async () => {
    const sessionId = await newSession(2);
    const bookingId = await book(sessionId, 2);
    await setFull(sessionId, true);

    await setFull(sessionId, false);
    expect(await read(sessionId)).toMatchObject({
      status: 'full',
      host_marked_full: false,
    });

    await setFull(sessionId, true);
    await release('Guest cancel', bookingId);
    expect((await read(sessionId)).status).toBe('full');

    await setFull(sessionId, false);
    expect(await read(sessionId)).toMatchObject({
      status: 'open',
      host_marked_full: false,
    });
  });

  it('refuses a Guest, another Host and anon, and a Cancelled Session', async () => {
    const sessionId = await newSession(4);
    for (const client of [guest.client, otherHost.client, createAnonClient()]) {
      for (const full of [true, false]) {
        const { error } = await client.rpc('host_set_session_full', {
          p_session_id: sessionId,
          p_marked_full: full,
        });
        expect(error?.code).toBe('42501');
      }
    }
    expect(await read(sessionId)).toMatchObject({
      status: 'open',
      host_marked_full: false,
    });

    const { error: cancelError } = await host.client.rpc(
      'host_cancel_session',
      { p_session_id: sessionId, p_reason: 'Kiln repair' },
    );
    expect(cancelError).toBeNull();
    for (const full of [true, false]) {
      const { error } = await host.client.rpc('host_set_session_full', {
        p_session_id: sessionId,
        p_marked_full: full,
      });
      expect(error?.message).toMatch(/Cancelled Session/);
    }
    expect((await read(sessionId)).status).toBe('cancelled');
  });

  it('lets no client write the mark directly', async () => {
    dayOffset += 1;
    const insert = await host.client.from('sessions').insert(
      sessionRow(listingId, {
        ...futureIsoRange(dayOffset, 4),
        host_marked_full: true,
      }),
    );
    expect(insert.error?.code).toBe('42501');

    const sessionId = await newSession(4);
    await host.client
      .from('sessions')
      .update({ host_marked_full: true })
      .eq('id', sessionId);
    expect((await read(sessionId)).host_marked_full).toBe(false);
  });

  it('takes a Walk-in Guest but no online Booking on a marked Session', async () => {
    const sessionId = await newSession(4);
    await setFull(sessionId, true);

    const online = await requestBooking(sessionId, 1);
    expect(online.error?.message).toMatch(/sold out or no longer open/);

    const walkIn = await addHostWalkInGuest(
      {
        sessionId,
        guestName: 'Somchai Walk-in',
        guestContact: '089-444-5555',
        adults: 1,
        youths: 0,
      },
      host.client,
    );
    expect(walkIn.error).toBeNull();
    expect(await read(sessionId)).toEqual({
      status: 'full',
      booked_seats: 1,
      host_marked_full: true,
    });
  });

  it('ignores the Open and Full statuses the live frontend still sends', async () => {
    const marked = await newSession(4);
    await setFull(marked, true);
    expect((await updateSession(marked, 4, 'open')).error).toBeNull();
    expect((await read(marked)).status).toBe('full');

    const soldOut = await newSession(2);
    const bookingId = await book(soldOut, 2);
    expect((await updateSession(soldOut, 2, 'full')).error).toBeNull();
    expect((await read(soldOut)).host_marked_full).toBe(false);
    await release('Guest cancel', bookingId);
    expect((await read(soldOut)).status).toBe('open');
  });

  describe('Listing save', () => {
    const range = () => futureSessionRange(5, 3, 2);

    async function freeListing(
      capacity: number,
    ): Promise<{ input: HostListingInput; id: string; sessionId: string }> {
      const input: HostListingInput = {
        ownerId: host.id,
        slug: `t24-${uniqueSuffix()}`,
        title: 'Marked Full Jam',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'BTS Ari Exit 3',
        price: 0,
        durationHours: 2,
        maxGroupSize: capacity,
        cancellationPolicy: 'free_24h',
        images: [{ url: 'https://example.com/cover.png', alt: 'Cover' }],
        about: { intro: 'Jam.', steps: [], included: [], goodToKnow: [] },
        status: 'published',
        sessions: [{ ...range(), capacity }],
      };
      const created = await createListingWithSessions(input, {
        client: host.client,
      });
      expect(created.error).toBeNull();
      const sessionId = created.listing!.sessions![0].id;
      return { input, id: created.listing!.id, sessionId };
    }

    async function save(id: string, input: HostListingInput) {
      const saved = await updateListingWithSessions(id, input, {
        client: host.client,
      });
      expect(saved.error).toBeNull();
      return saved.listing!.sessions![0];
    }

    it('keeps a Session marked after the form read it Full', async () => {
      const { input, id, sessionId } = await freeListing(8);
      const readByForm = await fetchMyListingBySlug(input.slug!, {
        client: host.client,
      });
      expect(readByForm.listing?.sessions?.[0]).toMatchObject({
        status: 'open',
        hostMarkedFull: false,
      });
      await setFull(sessionId, true);

      expect(await save(id, input)).toMatchObject({
        id: sessionId,
        status: 'full',
        hostMarkedFull: true,
      });
    });

    it('reopens a raised sold-out Session unless it is marked', async () => {
      for (const marked of [false, true]) {
        const { input, id, sessionId } = await freeListing(1);
        const booked = await createFreeBooking(
          {
            sessionId,
            adults: 1,
            youths: 0,
            guestName: 'Sold Out Guest',
            guestContact: '081-555-0100',
          },
          guest.client,
          null,
        );
        expect(booked.error).toBeNull();
        if (marked) await setFull(sessionId, true);

        const raised = await save(id, {
          ...input,
          maxGroupSize: 3,
          sessions: [{ ...input.sessions![0], capacity: 3 }],
        });
        expect(raised).toMatchObject({
          capacity: 3,
          status: marked ? 'full' : 'open',
        });
      }
    });
  });
});
