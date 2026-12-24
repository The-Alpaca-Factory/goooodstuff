import { afterAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createBookableSession,
  createListing,
  createSession,
  futureIsoRange,
  uniqueSuffix,
} from './helpers/fixtures';
import {
  createFreeBooking,
  fetchBookingById,
  fetchMyBookings,
} from '../../src/services/bookingsService';
import { guestCancelBooking } from '../../src/services/cancellationService';

describe('T5 (#43): Free Listing (฿0) Instant Checkout, Bookings, Tickets & RLS', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = uniqueSuffix();

  const studioIds: string[] = [];

  afterAll(async () => {
    // bookings.session_id uses ON DELETE RESTRICT, so bookings go first
    for (const studioId of studioIds) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }
    await registry.cleanupAll();
  });

  function newGuest(letter: 'a' | 'b' | 'c') {
    const names = {
      a: 'Nok Guest A',
      b: 'Beam Guest B',
      c: 'Ploy Guest C',
    };
    return registry.createUser({
      label: `t5-guest-${letter}`,
      displayName: names[letter],
    });
  }

  // One approved Studio with a published free Listing and one open Session.
  async function setup(
    options: {
      capacity?: number;
      listing?: Record<string, unknown>;
      session?: Record<string, unknown>;
    } = {},
  ) {
    const hostUser = await registry.createUser({
      label: 't5-host',
      displayName: 'Ari Community Host',
    });
    const adminUser = await registry.createUser({
      label: 't5-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });
    const fixture = await createBookableSession({
      host: hostUser,
      admin: adminUser,
      studio: { name: 'Ari Sketch & Walk Club' },
      listing: {
        category: 'Social',
        youth_allowed: true,
        youth_price: 0,
        ...options.listing,
      },
      session: {
        ...futureIsoRange(3, 7, 2),
        capacity: options.capacity ?? 4,
        ...options.session,
      },
    });
    studioIds.push(fixture.studioId);
    return { hostUser, adminUser, ...fixture };
  }

  async function bookFree(
    guest: TestUserContext,
    sessionId: string,
    adults: number,
    youths = 0,
  ) {
    const { booking, error } = await createFreeBooking(
      {
        sessionId,
        adults,
        youths,
        guestName: 'Nok Guest A',
        guestContact: '081-555-0199',
      },
      guest.client,
    );
    if (error || !booking) throw new Error(`Setup booking failed: ${error}`);
    return booking;
  }

  it('confirms a free (฿0) booking atomically, issues a GS-* ticket, increments booked_seats, and saves guest contact', async () => {
    const { sessionId, slug } = await setup();
    const guestA = await newGuest('a');

    const { booking, error } = await createFreeBooking(
      {
        sessionId,
        adults: 2,
        youths: 1,
        guestName: 'Nok Guest A',
        guestContact: '081-555-0199',
        guestNote: 'Bringing extra watercolor pens',
      },
      guestA.client,
    );

    expect(error).toBeNull();
    expect(booking).not.toBeNull();

    expect(booking!.status).toBe('confirmed');
    expect(booking!.payment_method).toBe('free');
    expect(booking!.ticket_code).toMatch(/^GS-[A-Z0-9]{5,}$/);
    expect(booking!.adults).toBe(2);
    expect(booking!.youths).toBe(1);
    expect(booking!.seat_count).toBe(3);
    expect(booking!.unit_price_snapshot).toBe(0);
    expect(booking!.youth_price_snapshot).toBe(0);
    expect(booking!.subtotal).toBe(0);
    expect(booking!.total).toBe(0);
    expect(booking!.cancellation_policy_snapshot).toBe('free_24h');
    expect(booking!.guest_contact).toBe('081-555-0199');
    expect(booking!.guest_note).toBe('Bringing extra watercolor pens');
    expect(booking!.guest_user_id).toBe(guestA.id);

    // Session booked_seats incremented atomically to 3 (capacity 4 -> still 'open')
    const { data: updatedSession, error: sessErr } = await adminClient
      .from('sessions')
      .select('booked_seats, capacity, status')
      .eq('id', sessionId)
      .single();

    expect(sessErr).toBeNull();
    expect(updatedSession?.booked_seats).toBe(3);
    expect(updatedSession?.status).toBe('open');

    // Guest A's profile contact_phone_or_line was auto-populated since it was empty
    const { data: guestProfile, error: profErr } = await guestA.client
      .from('profiles')
      .select('contact_phone_or_line')
      .eq('id', guestA.id)
      .single();

    expect(profErr).toBeNull();
    expect(guestProfile?.contact_phone_or_line).toBe('081-555-0199');

    // Service readers return mapped LiveBooking with canonical slug & confirmed status
    const { bookings: myBookings, error: myErr } = await fetchMyBookings(
      guestA.client,
    );
    expect(myErr).toBeNull();
    const matched = myBookings.find((b) => b.id === booking!.id);
    expect(matched).toBeDefined();
    expect(matched?.activitySlug).toBe(slug);
    expect(matched?.dbStatus).toBe('confirmed');
    expect(matched?.dbPaymentMethod).toBe('free');
    expect(matched?.totalPrice).toBe(0);

    const { booking: byId, error: byIdErr } = await fetchBookingById(
      booking!.id,
      guestA.client,
    );
    expect(byIdErr).toBeNull();
    expect(byId?.id).toBe(booking!.id);
    expect(byId?.ticketCode).toBe(booking!.ticket_code);
  });

  it('preserves immutable price and cancellation_policy snapshots even after the Host edits the Listing', async () => {
    const { hostUser, listingId, sessionId } = await setup({
      listing: { duration_hours: 1.5 },
    });
    const guestA = await newGuest('a');

    const { booking, error } = await createFreeBooking(
      {
        sessionId,
        adults: 1,
        youths: 0,
        guestName: 'Nok Guest A',
        guestContact: '@nokline',
      },
      guestA.client,
    );

    expect(error).toBeNull();
    expect(booking).not.toBeNull();
    expect(booking!.cancellation_policy_snapshot).toBe('free_24h');
    expect(booking!.unit_price_snapshot).toBe(0);
    expect(booking!.total).toBe(0);

    // Host later changes listing to paid (฿950) and non_refundable
    const { error: editErr } = await hostUser.client
      .from('listings')
      .update({
        price: 950,
        cancellation_policy: 'non_refundable',
        promptpay_qr_url: 'https://example.com/updated-qr.png',
      })
      .eq('id', listingId);

    expect(editErr).toBeNull();

    // Re-read existing Booking: snapshots must remain completely unchanged
    const { data: persisted, error: readErr } = await guestA.client
      .from('bookings')
      .select(
        'unit_price_snapshot, youth_price_snapshot, subtotal, total, cancellation_policy_snapshot',
      )
      .eq('id', booking!.id)
      .single();

    expect(readErr).toBeNull();
    expect(persisted?.unit_price_snapshot).toBe(0);
    expect(persisted?.youth_price_snapshot).toBe(0);
    expect(persisted?.subtotal).toBe(0);
    expect(persisted?.total).toBe(0);
    expect(persisted?.cancellation_policy_snapshot).toBe('free_24h');
  });

  describe('rejections', () => {
    it('rejects an over-capacity request', async () => {
      const { sessionId } = await setup();
      const [guestA, guestB] = await Promise.all([
        newGuest('a'),
        newGuest('b'),
      ]);
      // 3/4 seats booked -> requesting 2 seats must fail
      await bookFree(guestA, sessionId, 2, 1);

      const overCap = await createFreeBooking(
        {
          sessionId,
          adults: 2,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '089-111-2222',
        },
        guestB.client,
      );
      expect(overCap.booking).toBeNull();
      expect(overCap.error).toMatch(/not enough seats|remaining/i);
    });

    it('rejects a paid listing (price > 0)', async () => {
      const { hostUser, studioId } = await setup();
      const guestB = await newGuest('b');
      const paidListing = await createListing(hostUser.client, studioId, {
        price: 850,
        cancellation_policy: 'non_refundable',
      });
      const paidSessionId = await createSession(
        hostUser.client,
        paidListing.id,
        { ...futureIsoRange(6, 7, 2), capacity: 4 },
      );

      const paidAttempt = await createFreeBooking(
        {
          sessionId: paidSessionId,
          adults: 1,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '089-111-2222',
        },
        guestB.client,
      );
      expect(paidAttempt.booking).toBeNull();
      expect(paidAttempt.error).toMatch(/paid listings|promptpay/i);
    });

    it('rejects a missing contact', async () => {
      const { sessionId } = await setup();
      const guestB = await newGuest('b');

      const missingContact = await createFreeBooking(
        {
          sessionId,
          adults: 1,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '   ',
        },
        guestB.client,
      );
      expect(missingContact.booking).toBeNull();
      expect(missingContact.error).toMatch(/phone|line/i);
    });

    it('rejects an unauthenticated caller', async () => {
      const { sessionId } = await setup();

      const anonAttempt = await createFreeBooking(
        {
          sessionId,
          adults: 1,
          youths: 0,
          guestName: 'Anon User',
          guestContact: '089-000-0000',
        },
        anonClient,
      );
      expect(anonAttempt.booking).toBeNull();
      expect(anonAttempt.error).not.toBeNull();
    });
  });

  it('serializes concurrent bookings atomically and flips session status to full at capacity', async () => {
    const { sessionId } = await setup({ capacity: 2 });
    const [guestA, guestB, guestC] = await Promise.all([
      newGuest('a'),
      newGuest('b'),
      newGuest('c'),
    ]);

    // capacity = 2; 3 guests simultaneously request 1 seat each
    const results = await Promise.all([
      createFreeBooking(
        {
          sessionId,
          adults: 1,
          youths: 0,
          guestName: 'Nok Guest A',
          guestContact: '081-555-0199',
        },
        guestA.client,
      ),
      createFreeBooking(
        {
          sessionId,
          adults: 1,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '082-555-0299',
        },
        guestB.client,
      ),
      createFreeBooking(
        {
          sessionId,
          adults: 1,
          youths: 0,
          guestName: 'Ploy Guest C',
          guestContact: '083-555-0399',
        },
        guestC.client,
      ),
    ]);

    const successes = results.filter(
      (r) => r.booking !== null && r.error === null,
    );
    const failures = results.filter(
      (r) => r.booking === null && r.error !== null,
    );

    expect(successes).toHaveLength(2);
    expect(failures).toHaveLength(1);
    expect(failures[0].error).toMatch(
      /sold out|not enough seats|no longer open/i,
    );

    // Ticket codes must be unique
    expect(successes[0].booking!.ticket_code).not.toBe(
      successes[1].booking!.ticket_code,
    );

    // Session booked_seats must equal capacity (2) and status must be 'full'
    const { data: fullSession, error: fullErr } = await adminClient
      .from('sessions')
      .select('booked_seats, capacity, status')
      .eq('id', sessionId)
      .single();

    expect(fullErr).toBeNull();
    expect(fullSession?.booked_seats).toBe(2);
    expect(fullSession?.capacity).toBe(2);
    expect(fullSession?.status).toBe('full');
  });

  it('blocks further bookings on a session that is already full', async () => {
    const { sessionId } = await setup({ capacity: 2 });
    const [guestA, guestB, guestC] = await Promise.all([
      newGuest('a'),
      newGuest('b'),
      newGuest('c'),
    ]);
    await bookFree(guestA, sessionId, 1);
    await bookFree(guestB, sessionId, 1);

    const afterFull = await createFreeBooking(
      {
        sessionId,
        adults: 1,
        youths: 0,
        guestName: 'Late Guest',
        guestContact: '084-555-0499',
      },
      guestC.client,
    );
    expect(afterFull.booking).toBeNull();
    expect(afterFull.error).toMatch(/sold out|no longer open/i);
  });

  describe('strict RLS on bookings', () => {
    async function setupBooking() {
      const world = await setup();
      const [guestA, guestB] = await Promise.all([
        newGuest('a'),
        newGuest('b'),
      ]);
      const booking = await bookFree(guestA, world.sessionId, 2, 1);
      return { ...world, guestA, guestB, guestABookingId: booking.id };
    }

    it('lets Guest A read their own booking but hides it from Guest B', async () => {
      const { guestA, guestB, guestABookingId } = await setupBooking();

      const { data: guestARead, error: guestAErr } = await guestA.client
        .from('bookings')
        .select('id, ticket_code')
        .eq('id', guestABookingId)
        .maybeSingle();

      expect(guestAErr).toBeNull();
      expect(guestARead?.id).toBe(guestABookingId);

      const { data: guestBRead, error: guestBErr } = await guestB.client
        .from('bookings')
        .select('id, ticket_code')
        .eq('id', guestABookingId)
        .maybeSingle();

      expect(guestBErr).toBeNull();
      expect(guestBRead).toBeNull();

      const { booking: guestBServiceRead } = await fetchBookingById(
        guestABookingId,
        guestB.client,
      );
      expect(guestBServiceRead).toBeNull();
    });

    it("lets the Studio owner read Guest A's booking for their studio", async () => {
      const { hostUser, studioId, guestABookingId } = await setupBooking();

      const { data: hostRead, error: hostErr } = await hostUser.client
        .from('bookings')
        .select('id, guest_user_id, studio_id')
        .eq('id', guestABookingId)
        .maybeSingle();

      expect(hostErr).toBeNull();
      expect(hostRead?.id).toBe(guestABookingId);
      expect(hostRead?.studio_id).toBe(studioId);
    });

    it("lets a Platform Admin read Guest A's booking", async () => {
      const { adminUser, guestABookingId } = await setupBooking();

      const { data: adminRead, error: adminErr } = await adminUser.client
        .from('bookings')
        .select('id')
        .eq('id', guestABookingId)
        .maybeSingle();

      expect(adminErr).toBeNull();
      expect(adminRead?.id).toBe(guestABookingId);
    });

    it('rejects a direct client INSERT into public.bookings', async () => {
      const { guestA, sessionId, listingId, studioId } = await setupBooking();

      const { error: directInsertErr } = await guestA.client
        .from('bookings')
        .insert({
          ticket_code: `GS-HACK-${runSuffix}`,
          session_id: sessionId,
          listing_id: listingId,
          studio_id: studioId,
          guest_user_id: guestA.id,
          guest_name: 'RLS Bypass Attempt',
          guest_contact: '081-000-0000',
          adults: 1,
          youths: 0,
          unit_price_snapshot: 0,
          youth_price_snapshot: 0,
          subtotal: 0,
          total: 0,
          cancellation_policy_snapshot: 'free_24h',
          payment_method: 'free',
          status: 'confirmed',
        });
      expect(directInsertErr).not.toBeNull();
    });

    it('blocks direct client UPDATE and DELETE on public.bookings', async () => {
      const { guestA, guestABookingId } = await setupBooking();

      const { data: directUpdateRows } = await guestA.client
        .from('bookings')
        .update({ status: 'checked_in' })
        .eq('id', guestABookingId)
        .select('id');
      expect(directUpdateRows ?? []).toHaveLength(0);

      const { data: directDeleteRows } = await guestA.client
        .from('bookings')
        .delete()
        .eq('id', guestABookingId)
        .select('id');
      expect(directDeleteRows ?? []).toHaveLength(0);

      // Verify row was untouched
      const { data: verifiedRow } = await adminClient
        .from('bookings')
        .select('status')
        .eq('id', guestABookingId)
        .single();
      expect(verifiedRow?.status).toBe('confirmed');
    });
  });

  describe('one live free Booking per Guest per Session (#480)', () => {
    it('returns the existing Booking for concurrent requests and takes Seats once', async () => {
      const { sessionId } = await setup({ capacity: 4 });
      const guestA = await newGuest('a');

      const results = await Promise.all(
        [1, 2, 3].map(() =>
          createFreeBooking(
            {
              sessionId,
              adults: 2,
              youths: 0,
              guestName: 'Nok Guest A',
              guestContact: '081-555-0199',
            },
            guestA.client,
          ),
        ),
      );

      for (const r of results) expect(r.error).toBeNull();
      const ids = new Set(results.map((r) => r.booking!.id));
      expect(ids.size).toBe(1);

      const { data: rows } = await adminClient
        .from('bookings')
        .select('id')
        .eq('session_id', sessionId)
        .eq('guest_user_id', guestA.id);
      expect(rows).toHaveLength(1);

      const { data: session } = await adminClient
        .from('sessions')
        .select('booked_seats')
        .eq('id', sessionId)
        .single();
      expect(session?.booked_seats).toBe(2);
    });

    it('makes a new Booking after the Guest cancels', async () => {
      const { sessionId } = await setup({ capacity: 4 });
      const guestA = await newGuest('a');

      const first = await bookFree(guestA, sessionId, 2);
      const cancelRes = await guestCancelBooking(first.id, {
        client: guestA.client,
        notifier: null,
      });
      expect(cancelRes.error).toBeNull();

      const second = await bookFree(guestA, sessionId, 1);
      expect(second.id).not.toBe(first.id);
      expect(second.status).toBe('confirmed');

      const { data: session } = await adminClient
        .from('sessions')
        .select('booked_seats')
        .eq('id', sessionId)
        .single();
      expect(session?.booked_seats).toBe(1);
    });

    it('returns the Checked In Booking for a repeat request', async () => {
      const { sessionId } = await setup({ capacity: 4 });
      const guestA = await newGuest('a');

      const first = await bookFree(guestA, sessionId, 2);
      const { error: updErr } = await adminClient
        .from('bookings')
        .update({ status: 'checked_in' })
        .eq('id', first.id);
      expect(updErr).toBeNull();

      const again = await bookFree(guestA, sessionId, 2);
      expect(again.id).toBe(first.id);

      const { data: session } = await adminClient
        .from('sessions')
        .select('booked_seats')
        .eq('id', sessionId)
        .single();
      expect(session?.booked_seats).toBe(2);
    });

    it('still lets another User book the same Session', async () => {
      const { sessionId } = await setup({ capacity: 4 });
      const guestA = await newGuest('a');
      const guestB = await newGuest('b');

      const a = await bookFree(guestA, sessionId, 1);
      const b = await bookFree(guestB, sessionId, 1);
      expect(b.id).not.toBe(a.id);

      const { data: session } = await adminClient
        .from('sessions')
        .select('booked_seats')
        .eq('id', sessionId)
        .single();
      expect(session?.booked_seats).toBe(2);
    });
  });
});
