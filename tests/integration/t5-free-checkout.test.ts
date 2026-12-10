import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createFreeBooking,
  fetchBookingById,
  fetchMyBookings,
} from '../../src/services/bookingsService';

function futureIsoRange(
  daysAhead: number,
  startHourUtc = 7,
  durationHours = 2,
) {
  const start = new Date(
    Date.now() +
      daysAhead * 24 * 60 * 60 * 1000 +
      startHourUtc * 60 * 60 * 1000,
  );
  const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
  return {
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
  };
}

describe('T5 (#43): Free Listing (฿0) Instant Checkout, Bookings, Tickets & RLS', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = crypto.randomBytes(4).toString('hex');

  let hostUser: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let guestC: TestUserContext;
  let adminUser: TestUserContext;

  let studioId = '';
  let freeListingId = '';
  let freeListingSlug = '';
  let snapshotListingId = '';
  let paidListingId = '';

  let openFreeSessionId = '';
  let concurrencySessionId = '';
  let snapshotSessionId = '';
  let paidSessionId = '';

  const createdBookingIds: string[] = [];

  beforeAll(async () => {
    hostUser = await registry.createUser({
      label: 't5-host',
      displayName: 'Ari Community Host',
    });
    guestA = await registry.createUser({
      label: 't5-guest-a',
      displayName: 'Nok Guest A',
    });
    guestB = await registry.createUser({
      label: 't5-guest-b',
      displayName: 'Beam Guest B',
    });
    guestC = await registry.createUser({
      label: 't5-guest-c',
      displayName: 'Ploy Guest C',
    });
    adminUser = await registry.createUser({
      label: 't5-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });

    // Host creates a Studio and Admin approves it
    const { data: studio, error: studioErr } = await hostUser.client
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: 'Ari Sketch & Walk Club',
        bio: 'Free and paid neighborhood creative sessions in Ari.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft', 'Social'],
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

    if (approveErr) {
      throw new Error(`Approve studio failed: ${approveErr.message}`);
    }

    // 1. Published Free Listing (฿0, free_24h)
    freeListingSlug = `t5-${runSuffix}-free-sketch`;
    const { data: freeListing, error: freeListingErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: freeListingSlug,
        title: 'Sunday Ari Courtyard Sketch Meetup',
        tagline: 'Bring a notebook and draw Ari shophouses together.',
        category: 'Social',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4 Courtyard',
        price: 0,
        youth_allowed: true,
        youth_price: 0,
        duration_hours: 2,
        max_group_size: 6,
        cancellation_policy: 'free_24h',
        status: 'published',
      })
      .select('id')
      .single();

    if (freeListingErr || !freeListing) {
      throw new Error(`Setup free listing failed: ${freeListingErr?.message}`);
    }
    freeListingId = freeListing.id;

    // 2. Published Free Listing for snapshot immutability check (starts free_24h, later mutated)
    const { data: snapListing, error: snapListingErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: `t5-${runSuffix}-snapshot-free`,
        title: 'Talad Noi Photo Walk',
        tagline: 'Morning street photography stroll.',
        category: 'Culture',
        neighborhood: 'Talad Noi',
        meeting_point: 'Soi Wanit 2',
        price: 0,
        duration_hours: 1.5,
        max_group_size: 8,
        cancellation_policy: 'free_24h',
        status: 'published',
      })
      .select('id')
      .single();

    if (snapListingErr || !snapListing) {
      throw new Error(
        `Setup snapshot listing failed: ${snapListingErr?.message}`,
      );
    }
    snapshotListingId = snapListing.id;

    // 3. Published Paid Listing (฿850 with Static PromptPay QR)
    const { data: paidListing, error: paidListingErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: `t5-${runSuffix}-paid-ceramics`,
        title: 'Wheel-Thrown Matcha Bowl',
        tagline: 'Two hours on the wheel with kiln firing.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Ari Clay Studio',
        price: 850,
        duration_hours: 2,
        max_group_size: 6,
        cancellation_policy: 'non_refundable',
        promptpay_qr_url: 'https://example.com/static-promptpay-qr.png',
        status: 'published',
      })
      .select('id')
      .single();

    if (paidListingErr || !paidListing) {
      throw new Error(`Setup paid listing failed: ${paidListingErr?.message}`);
    }
    paidListingId = paidListing.id;

    // Create upcoming sessions for each test scenario
    const s1Time = futureIsoRange(3, 7, 2);
    const s2Time = futureIsoRange(4, 7, 2);
    const s3Time = futureIsoRange(5, 7, 1.5);
    const s4Time = futureIsoRange(6, 7, 2);

    const { data: sessions, error: sessionsErr } = await hostUser.client
      .from('sessions')
      .insert([
        {
          listing_id: freeListingId,
          starts_at: s1Time.starts_at,
          ends_at: s1Time.ends_at,
          capacity: 4,
          status: 'open',
        },
        {
          listing_id: freeListingId,
          starts_at: s2Time.starts_at,
          ends_at: s2Time.ends_at,
          capacity: 2,
          status: 'open',
        },
        {
          listing_id: snapshotListingId,
          starts_at: s3Time.starts_at,
          ends_at: s3Time.ends_at,
          capacity: 4,
          status: 'open',
        },
        {
          listing_id: paidListingId,
          starts_at: s4Time.starts_at,
          ends_at: s4Time.ends_at,
          capacity: 4,
          status: 'open',
        },
      ])
      .select('id, listing_id, capacity');

    if (sessionsErr || !sessions || sessions.length !== 4) {
      throw new Error(`Setup sessions failed: ${sessionsErr?.message}`);
    }

    openFreeSessionId = sessions[0].id;
    concurrencySessionId = sessions[1].id;
    snapshotSessionId = sessions[2].id;
    paidSessionId = sessions[3].id;
  });

  afterAll(async () => {
    // Delete bookings first because bookings.session_id uses ON DELETE RESTRICT
    if (createdBookingIds.length > 0) {
      await adminClient.from('bookings').delete().in('id', createdBookingIds);
    }
    if (studioId) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }
    await registry.cleanupAll();
  });

  it('confirms a free (฿0) booking atomically, issues a GS-* ticket, increments booked_seats, and saves guest contact', async () => {
    const { booking, error } = await createFreeBooking(
      {
        sessionId: openFreeSessionId,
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
    createdBookingIds.push(booking!.id);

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
      .eq('id', openFreeSessionId)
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
    expect(matched?.activitySlug).toBe(freeListingSlug);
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
    const { booking, error } = await createFreeBooking(
      {
        sessionId: snapshotSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Nok Guest A',
        guestContact: '@nokline',
      },
      guestA.client,
    );

    expect(error).toBeNull();
    expect(booking).not.toBeNull();
    createdBookingIds.push(booking!.id);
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
      .eq('id', snapshotListingId);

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

  it('rejects over-capacity requests, paid listings (price > 0), missing contact, and unauthenticated callers', async () => {
    // openFreeSessionId has 3/4 seats booked -> requesting 2 seats must fail
    const overCap = await createFreeBooking(
      {
        sessionId: openFreeSessionId,
        adults: 2,
        youths: 0,
        guestName: 'Beam Guest B',
        guestContact: '089-111-2222',
      },
      guestB.client,
    );
    expect(overCap.booking).toBeNull();
    expect(overCap.error).toMatch(/not enough seats|remaining/i);

    // Paid listing (฿850) must be rejected by create_free_booking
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

    // Empty contact must be rejected
    const missingContact = await createFreeBooking(
      {
        sessionId: openFreeSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Beam Guest B',
        guestContact: '   ',
      },
      guestB.client,
    );
    expect(missingContact.booking).toBeNull();
    expect(missingContact.error).toMatch(/phone|line/i);

    // Unauthenticated anon client cannot invoke create_free_booking
    const anonAttempt = await createFreeBooking(
      {
        sessionId: openFreeSessionId,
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

  it('serializes concurrent bookings atomically, flips session status to full at capacity, and blocks further bookings', async () => {
    // concurrencySessionId has capacity = 2; 3 guests simultaneously request 1 seat each
    const results = await Promise.all([
      createFreeBooking(
        {
          sessionId: concurrencySessionId,
          adults: 1,
          youths: 0,
          guestName: 'Nok Guest A',
          guestContact: '081-555-0199',
        },
        guestA.client,
      ),
      createFreeBooking(
        {
          sessionId: concurrencySessionId,
          adults: 1,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '082-555-0299',
        },
        guestB.client,
      ),
      createFreeBooking(
        {
          sessionId: concurrencySessionId,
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

    for (const s of successes) {
      createdBookingIds.push(s.booking!.id);
    }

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
      .eq('id', concurrencySessionId)
      .single();

    expect(fullErr).toBeNull();
    expect(fullSession?.booked_seats).toBe(2);
    expect(fullSession?.capacity).toBe(2);
    expect(fullSession?.status).toBe('full');

    // Booking an already-full session must fail cleanly
    const afterFull = await createFreeBooking(
      {
        sessionId: concurrencySessionId,
        adults: 1,
        youths: 0,
        guestName: 'Late Guest',
        guestContact: '084-555-0499',
      },
      guestA.client,
    );
    expect(afterFull.booking).toBeNull();
    expect(afterFull.error).toMatch(/sold out|no longer open/i);
  });

  it('enforces strict RLS: Guest isolation, Studio owner visibility, Admin visibility, and blocks direct client writes', async () => {
    const guestABookingId = createdBookingIds[0];
    expect(guestABookingId).toBeTruthy();

    // 1. Guest A can read their own booking
    const { data: guestARead, error: guestAErr } = await guestA.client
      .from('bookings')
      .select('id, ticket_code')
      .eq('id', guestABookingId)
      .maybeSingle();

    expect(guestAErr).toBeNull();
    expect(guestARead?.id).toBe(guestABookingId);

    // 2. Guest B CANNOT read Guest A's booking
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

    // 3. Studio owner CAN read Guest A's booking for their studio
    const { data: hostRead, error: hostErr } = await hostUser.client
      .from('bookings')
      .select('id, guest_user_id, studio_id')
      .eq('id', guestABookingId)
      .maybeSingle();

    expect(hostErr).toBeNull();
    expect(hostRead?.id).toBe(guestABookingId);
    expect(hostRead?.studio_id).toBe(studioId);

    // 4. Platform Admin CAN read Guest A's booking
    const { data: adminRead, error: adminErr } = await adminUser.client
      .from('bookings')
      .select('id')
      .eq('id', guestABookingId)
      .maybeSingle();

    expect(adminErr).toBeNull();
    expect(adminRead?.id).toBe(guestABookingId);

    // 5. Direct client INSERT into public.bookings is rejected by RLS
    const { error: directInsertErr } = await guestA.client
      .from('bookings')
      .insert({
        ticket_code: `GS-HACK-${runSuffix}`,
        session_id: openFreeSessionId,
        listing_id: freeListingId,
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

    // 6. Direct client UPDATE and DELETE on public.bookings are blocked by RLS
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
