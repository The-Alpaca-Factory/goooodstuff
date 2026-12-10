import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import {
  createFreeBooking,
  createPaidBooking,
  fetchMyBookings,
  TRANSFER_SLIPS_BUCKET,
  uploadTransferSlip,
} from '../../src/services/bookingsService';
import { approveHostBooking } from '../../src/services/hostGuestsService';
import {
  getGuestCancellationEligibility,
  guestCancelBooking,
  hostCancelSession,
  hostMarkBookingRefunded,
} from '../../src/services/cancellationService';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeSlipBlob(mime = 'image/png'): Blob {
  return new Blob([TINY_PNG_BYTES], { type: mime });
}

function hoursFromNowRange(hoursAhead: number, durationHours = 2) {
  const start = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
  return {
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
  };
}

describe('T8 (#46): Guest Self-Cancellation, Host Session Cancellation & Refund Tracking', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = crypto.randomBytes(4).toString('hex');

  let hostUser: TestUserContext;
  let otherHostUser: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let guestC: TestUserContext;
  let adminUser: TestUserContext;

  let studioId = '';
  let otherStudioId = '';

  let free24hPaidListingId = '';
  let nonRefundablePaidListingId = '';
  let freeZeroListingId = '';

  // Sessions for Guest self-cancel tests
  let reopenSessionId = ''; // free_24h paid, cap 2, >48h ahead
  let within24hSessionId = ''; // free_24h paid, cap 4, +12h ahead (inside 24h cutoff)
  let nonRefundableGuestSessionId = ''; // non_refundable paid, cap 4, >72h ahead
  let freeZeroGuestCancelSessionId = ''; // free_24h ฿0, cap 4, >72h ahead

  // Sessions for Host cancel session tests
  let hostCancelNonRefSessionId = ''; // non_refundable paid, cap 6, >72h ahead
  let hostCancelFreeSessionId = ''; // free_24h ฿0, cap 4, >72h ahead

  const uploadedSlipPaths: string[] = [];
  const createdBookingIds: string[] = [];

  beforeAll(async () => {
    hostUser = await registry.createUser({
      label: 't8-host',
      displayName: 'Ekkamai Ceramic Host',
    });
    otherHostUser = await registry.createUser({
      label: 't8-other-host',
      displayName: 'Other Studio Host',
    });
    guestA = await registry.createUser({
      label: 't8-guest-a',
      displayName: 'Ploy Guest A',
    });
    guestB = await registry.createUser({
      label: 't8-guest-b',
      displayName: 'Mint Guest B',
    });
    guestC = await registry.createUser({
      label: 't8-guest-c',
      displayName: 'Ken Guest C',
    });
    adminUser = await registry.createUser({
      label: 't8-admin',
      displayName: 'T8 Platform Admin',
      isAdmin: true,
    });

    // 1. Studios (approved)
    const { data: studio, error: studioErr } = await hostUser.client
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: 'Ekkamai Kiln & Clay',
        bio: 'Small-batch wheel throwing and hand-building studio.',
        primary_neighborhood: 'Ekkamai',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();

    if (studioErr || !studio) {
      throw new Error(`Setup primary studio failed: ${studioErr?.message}`);
    }
    studioId = studio.id;

    const { data: otherStudio, error: otherStudioErr } =
      await otherHostUser.client
        .from('studios')
        .insert({
          owner_id: otherHostUser.id,
          name: 'Thonglor Rival Studio',
          bio: 'Unrelated studio for authorization checks.',
          primary_neighborhood: 'Thonglor',
          teaching_categories: ['Craft'],
        })
        .select('id')
        .single();

    if (otherStudioErr || !otherStudio) {
      throw new Error(`Setup rival studio failed: ${otherStudioErr?.message}`);
    }
    otherStudioId = otherStudio.id;

    const { error: approveErr } = await adminUser.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .in('id', [studioId, otherStudioId]);

    if (approveErr) {
      throw new Error(`Approve studios failed: ${approveErr.message}`);
    }

    // 2. Three Listings:
    //    (a) Paid Listing with free_24h policy
    //    (b) Paid Listing with non_refundable policy
    //    (c) Free (฿0) Listing with free_24h policy
    const { data: listings, error: listingsErr } = await hostUser.client
      .from('listings')
      .insert([
        {
          studio_id: studioId,
          slug: `t8-${runSuffix}-wheel-throwing-24h`,
          title: 'Ekkamai Wheel Throwing (24h Free Cancel)',
          tagline: 'Shape your own stoneware mug.',
          category: 'Craft',
          neighborhood: 'Ekkamai',
          meeting_point: 'Ekkamai Soi 10 Kiln House',
          price: 1200,
          youth_allowed: false,
          youth_price: 0,
          duration_hours: 2,
          max_group_size: 6,
          cancellation_policy: 'free_24h',
          promptpay_qr_url: 'https://example.com/ekkamai-qr.png',
          promptpay_account_name: 'Ekkamai Kiln & Clay',
          promptpay_id: '081-222-3333',
          status: 'published',
        },
        {
          studio_id: studioId,
          slug: `t8-${runSuffix}-raku-non-refundable`,
          title: 'Weekend Raku Firing (Non-refundable)',
          tagline: 'Special kiln firing with custom glazes.',
          category: 'Craft',
          neighborhood: 'Ekkamai',
          meeting_point: 'Ekkamai Soi 10 Courtyard',
          price: 1800,
          youth_allowed: false,
          youth_price: 0,
          duration_hours: 3,
          max_group_size: 6,
          cancellation_policy: 'non_refundable',
          promptpay_qr_url: 'https://example.com/ekkamai-qr.png',
          promptpay_account_name: 'Ekkamai Kiln & Clay',
          promptpay_id: '081-222-3333',
          status: 'published',
        },
        {
          studio_id: studioId,
          slug: `t8-${runSuffix}-open-studio-free`,
          title: 'Free Kiln Unloading Social',
          tagline: 'Drop by for iced tea and kiln unloading.',
          category: 'Social',
          neighborhood: 'Ekkamai',
          meeting_point: 'Ekkamai Soi 10 Garden',
          price: 0,
          youth_allowed: false,
          youth_price: 0,
          duration_hours: 1,
          max_group_size: 6,
          cancellation_policy: 'free_24h',
          status: 'published',
        },
      ])
      .select('id, slug');

    if (listingsErr || !listings || listings.length !== 3) {
      throw new Error(`Setup listings failed: ${listingsErr?.message}`);
    }

    free24hPaidListingId = listings.find((l) =>
      l.slug.includes('wheel-throwing-24h'),
    )!.id;
    nonRefundablePaidListingId = listings.find((l) =>
      l.slug.includes('raku-non-refundable'),
    )!.id;
    freeZeroListingId = listings.find((l) =>
      l.slug.includes('open-studio-free'),
    )!.id;

    // 3. Create Sessions
    const rReopen = hoursFromNowRange(60, 2);
    const rWithin24h = hoursFromNowRange(12, 2);
    const rNonRefGuest = hoursFromNowRange(72, 3);
    const rFreeZeroGuest = hoursFromNowRange(72, 1);
    const rHostCancelNonRef = hoursFromNowRange(96, 3);
    const rHostCancelFree = hoursFromNowRange(96, 1);

    const { data: sessions, error: sessionsErr } = await hostUser.client
      .from('sessions')
      .insert([
        {
          listing_id: free24hPaidListingId,
          starts_at: rReopen.starts_at,
          ends_at: rReopen.ends_at,
          capacity: 2,
          status: 'open',
        },
        {
          listing_id: free24hPaidListingId,
          starts_at: rWithin24h.starts_at,
          ends_at: rWithin24h.ends_at,
          capacity: 4,
          status: 'open',
        },
        {
          listing_id: nonRefundablePaidListingId,
          starts_at: rNonRefGuest.starts_at,
          ends_at: rNonRefGuest.ends_at,
          capacity: 4,
          status: 'open',
        },
        {
          listing_id: freeZeroListingId,
          starts_at: rFreeZeroGuest.starts_at,
          ends_at: rFreeZeroGuest.ends_at,
          capacity: 4,
          status: 'open',
        },
        {
          listing_id: nonRefundablePaidListingId,
          starts_at: rHostCancelNonRef.starts_at,
          ends_at: rHostCancelNonRef.ends_at,
          capacity: 6,
          status: 'open',
        },
        {
          listing_id: freeZeroListingId,
          starts_at: rHostCancelFree.starts_at,
          ends_at: rHostCancelFree.ends_at,
          capacity: 4,
          status: 'open',
        },
      ])
      .select('id, listing_id, capacity, starts_at');

    if (sessionsErr || !sessions || sessions.length !== 6) {
      throw new Error(`Setup sessions failed: ${sessionsErr?.message}`);
    }

    reopenSessionId = sessions.find(
      (s) => s.listing_id === free24hPaidListingId && s.capacity === 2,
    )!.id;
    within24hSessionId = sessions.find(
      (s) => s.listing_id === free24hPaidListingId && s.capacity === 4,
    )!.id;
    nonRefundableGuestSessionId = sessions.find(
      (s) => s.listing_id === nonRefundablePaidListingId && s.capacity === 4,
    )!.id;
    freeZeroGuestCancelSessionId = sessions.find(
      (s) =>
        s.listing_id === freeZeroListingId &&
        new Date(s.starts_at).getTime() ===
          new Date(rFreeZeroGuest.starts_at).getTime(),
    )!.id;
    hostCancelNonRefSessionId = sessions.find(
      (s) => s.listing_id === nonRefundablePaidListingId && s.capacity === 6,
    )!.id;
    hostCancelFreeSessionId = sessions.find(
      (s) =>
        s.listing_id === freeZeroListingId &&
        new Date(s.starts_at).getTime() ===
          new Date(rHostCancelFree.starts_at).getTime(),
    )!.id;
  });

  afterAll(async () => {
    if (createdBookingIds.length > 0) {
      await adminClient.from('bookings').delete().in('id', createdBookingIds);
    }
    if (studioId) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }
    if (uploadedSlipPaths.length > 0) {
      await adminClient.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .remove(uploadedSlipPaths);
    }
    await registry.cleanupAll();
  });

  async function uploadSlipFor(user: TestUserContext, filename: string) {
    const res = await uploadTransferSlip(
      makeSlipBlob('image/png'),
      filename,
      user.client,
    );
    expect(res.error).toBeNull();
    expect(res.path).toBeTruthy();
    uploadedSlipPaths.push(res.path!);
    return res.path!;
  }

  it('allows Guest self-cancellation on paid free_24h booking >24h before start, releases seats & reopens full Session, emails Host with Guest contact, and sets ฿0 free cancellations to cancelled', async () => {
    // 1. Guest A fills reopenSessionId (2/2 seats -> status 'full'), Host approves
    const slipPath = await uploadSlipFor(guestA, 't8-reopen-slip.png');
    const paidRes = await createPaidBooking(
      {
        sessionId: reopenSessionId,
        adults: 2,
        youths: 0,
        guestName: 'Ploy Guest A',
        guestContact: '089-123-4567 / LINE @ploy_bkk',
        transferSlipPath: slipPath,
      },
      { client: guestA.client, notifier: null },
    );
    expect(paidRes.error).toBeNull();
    const paidBookingId = paidRes.booking!.id;
    createdBookingIds.push(paidBookingId);

    const approveRes = await approveHostBooking(paidBookingId, {
      client: hostUser.client,
      notifier: null,
    });
    expect(approveRes.error).toBeNull();
    expect(approveRes.booking?.status).toBe('confirmed');

    const { data: fullSession } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', reopenSessionId)
      .single();
    expect(fullSession?.booked_seats).toBe(2);
    expect(fullSession?.status).toBe('full');

    // 2. Unrelated Guest B and anon cannot cancel Guest A's booking
    const rivalGuestCancel = await guestCancelBooking(paidBookingId, {
      client: guestB.client,
      notifier: null,
    });
    expect(rivalGuestCancel.booking).toBeNull();
    expect(rivalGuestCancel.error).toMatch(/forbidden|only the booking guest/i);

    const anonCancel = await anonClient.rpc('guest_cancel_booking', {
      p_booking_id: paidBookingId,
    });
    expect(anonCancel.error).toBeTruthy();

    // 3. Guest A self-cancels >24h before start
    const mockEmail = createMockEmailTransport();
    const cancelRes = await guestCancelBooking(paidBookingId, {
      client: guestA.client,
      emailTransport: mockEmail.transport,
      notificationContext: {
        hostEmail: hostUser.email,
      },
    });

    expect(cancelRes.error).toBeNull();
    expect(cancelRes.booking?.status).toBe('cancelled_refund_pending');
    expect(cancelRes.booking?.cancelled_at).toBeTruthy();
    expect(cancelRes.notificationDispatched).toBe(true);
    expect(cancelRes.notificationError).toBeNull();

    // Verify Session atomically decremented booked_seats & reopened 'full' -> 'open'
    const { data: reopenedSession } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', reopenSessionId)
      .single();
    expect(reopenedSession?.booked_seats).toBe(0);
    expect(reopenedSession?.status).toBe('open');

    // Verify Host email includes guest_cancelled event tag + Guest contact for PromptPay refund
    expect(mockEmail.sentMessages).toHaveLength(1);
    const hostMsg = mockEmail.sentMessages[0];
    expect(hostMsg.to).toBe(hostUser.email);
    expect(hostMsg.subject).toContain(
      'Ekkamai Wheel Throwing (24h Free Cancel)',
    );
    expect(hostMsg.text).toContain('089-123-4567 / LINE @ploy_bkk');
    expect(hostMsg.text).toContain('฿2,400');
    expect(hostMsg.text).toContain(cancelRes.booking!.ticket_code);
    expect(hostMsg.tags).toEqual([{ name: 'event', value: 'guest_cancelled' }]);

    // 4. Re-cancelling an already cancelled booking is rejected cleanly
    const repeatCancel = await guestCancelBooking(paidBookingId, {
      client: guestA.client,
      notifier: null,
    });
    expect(repeatCancel.booking).toBeNull();
    expect(repeatCancel.error).toMatch(/only upcoming bookings/i);

    // 5. Free (฿0) booking self-cancellation transitions directly to 'cancelled' (not refund pending)
    const freeRes = await createFreeBooking(
      {
        sessionId: freeZeroGuestCancelSessionId,
        adults: 2,
        youths: 0,
        guestName: 'Ploy Guest A',
        guestContact: '089-123-4567',
      },
      guestA.client,
    );
    expect(freeRes.error).toBeNull();
    const freeBookingId = freeRes.booking!.id;
    createdBookingIds.push(freeBookingId);

    const freeCancelRes = await guestCancelBooking(freeBookingId, {
      client: guestA.client,
      notifier: null,
    });
    expect(freeCancelRes.error).toBeNull();
    expect(freeCancelRes.booking?.status).toBe('cancelled');
    expect(freeCancelRes.booking?.cancelled_at).toBeTruthy();

    const { data: freeSessionAfter } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', freeZeroGuestCancelSessionId)
      .single();
    expect(freeSessionAfter?.booked_seats).toBe(0);
    expect(freeSessionAfter?.status).toBe('open');
  });

  it('rejects Guest self-cancellation when snapshotted policy is non_refundable (even if Host later changes Listing policy) or when Session starts within 24 hours', async () => {
    // 1. Booking on non_refundable Listing (>72h ahead)
    const slipNonRef = await uploadSlipFor(guestA, 't8-nonref-slip.png');
    const nonRefBookingRes = await createPaidBooking(
      {
        sessionId: nonRefundableGuestSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Ploy Guest A',
        guestContact: '089-123-4567',
        transferSlipPath: slipNonRef,
      },
      { client: guestA.client, notifier: null },
    );
    expect(nonRefBookingRes.error).toBeNull();
    const nonRefBookingId = nonRefBookingRes.booking!.id;
    createdBookingIds.push(nonRefBookingId);
    expect(nonRefBookingRes.booking?.cancellation_policy_snapshot).toBe(
      'non_refundable',
    );

    await approveHostBooking(nonRefBookingId, {
      client: hostUser.client,
      notifier: null,
    });

    // Host later changes Listing policy from 'non_refundable' to 'free_24h' — snapshot must stay immutable!
    const { error: policyUpdateErr } = await hostUser.client
      .from('listings')
      .update({ cancellation_policy: 'free_24h' })
      .eq('id', nonRefundablePaidListingId);
    expect(policyUpdateErr).toBeNull();

    const nonRefCancelAttempt = await guestCancelBooking(nonRefBookingId, {
      client: guestA.client,
      notifier: null,
    });
    expect(nonRefCancelAttempt.booking).toBeNull();
    expect(nonRefCancelAttempt.error).toMatch(/non-refundable/i);

    // Restore listing policy back to 'non_refundable' for the Host cancel test below
    await hostUser.client
      .from('listings')
      .update({ cancellation_policy: 'non_refundable' })
      .eq('id', nonRefundablePaidListingId);

    // Verify seats were NOT released
    const { data: nonRefSessionAfter } = await adminClient
      .from('sessions')
      .select('booked_seats')
      .eq('id', nonRefundableGuestSessionId)
      .single();
    expect(nonRefSessionAfter?.booked_seats).toBe(1);

    // 2. Booking on free_24h Listing starting in 12 hours (<= 24h cutoff)
    const slipWithin24h = await uploadSlipFor(guestB, 't8-within24h-slip.png');
    const within24hBookingRes = await createPaidBooking(
      {
        sessionId: within24hSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Mint Guest B',
        guestContact: '082-111-2222',
        transferSlipPath: slipWithin24h,
      },
      { client: guestB.client, notifier: null },
    );
    expect(within24hBookingRes.error).toBeNull();
    const within24hBookingId = within24hBookingRes.booking!.id;
    createdBookingIds.push(within24hBookingId);

    await approveHostBooking(within24hBookingId, {
      client: hostUser.client,
      notifier: null,
    });

    const within24hAttempt = await guestCancelBooking(within24hBookingId, {
      client: guestB.client,
      notifier: null,
    });
    expect(within24hAttempt.booking).toBeNull();
    expect(within24hAttempt.error).toMatch(/24 hours/i);

    // Verify UI eligibility helper mirrors exact server rules
    expect(
      getGuestCancellationEligibility({
        dbStatus: 'confirmed',
        cancellationPolicySnapshot: 'non_refundable',
        startsAt: hoursFromNowRange(72).starts_at,
      }),
    ).toEqual({ canCancel: false, reasonLabel: 'Non-refundable' });

    expect(
      getGuestCancellationEligibility({
        dbStatus: 'confirmed',
        cancellationPolicySnapshot: 'free_24h',
        startsAt: hoursFromNowRange(12).starts_at,
      }),
    ).toEqual({
      canCancel: false,
      reasonLabel: 'Within 24h cutoff — non-refundable',
    });

    expect(
      getGuestCancellationEligibility({
        dbStatus: 'confirmed',
        cancellationPolicySnapshot: 'free_24h',
        startsAt: hoursFromNowRange(48).starts_at,
      }),
    ).toEqual({ canCancel: true, reasonLabel: null });
  });

  it('allows Host to cancel a non_refundable Session with reason, overrides policy for confirmed & pending bookings (and free bookings), blocks new bookings, and emails affected Guests', async () => {
    // 1. Setup 2 paid bookings on hostCancelNonRefSessionId:
    //    - Guest A: confirmed (1 seat, ฿1,800, non_refundable)
    //    - Guest B: pending_verification (2 seats, ฿3,600, non_refundable)
    const slipA = await uploadSlipFor(guestA, 't8-host-cancel-a.png');
    const bookingARes = await createPaidBooking(
      {
        sessionId: hostCancelNonRefSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Ploy Guest A',
        guestContact: '089-123-4567',
        transferSlipPath: slipA,
      },
      { client: guestA.client, notifier: null },
    );
    expect(bookingARes.error).toBeNull();
    const bookingAId = bookingARes.booking!.id;
    createdBookingIds.push(bookingAId);

    await approveHostBooking(bookingAId, {
      client: hostUser.client,
      notifier: null,
    });

    const slipB = await uploadSlipFor(guestB, 't8-host-cancel-b.png');
    const bookingBRes = await createPaidBooking(
      {
        sessionId: hostCancelNonRefSessionId,
        adults: 2,
        youths: 0,
        guestName: 'Mint Guest B',
        guestContact: '082-111-2222',
        transferSlipPath: slipB,
      },
      { client: guestB.client, notifier: null },
    );
    expect(bookingBRes.error).toBeNull();
    const bookingBId = bookingBRes.booking!.id;
    createdBookingIds.push(bookingBId);

    // 2. Non-owner Host, Guest, and anon CANNOT call host_cancel_session
    const rivalHostCancel = await hostCancelSession(
      hostCancelNonRefSessionId,
      'Unauthorized cancel attempt',
      { client: otherHostUser.client, notifier: null },
    );
    expect(rivalHostCancel.bookings).toHaveLength(0);
    expect(rivalHostCancel.error).toMatch(/forbidden|owning studio host/i);

    const guestAttemptHostCancel = await hostCancelSession(
      hostCancelNonRefSessionId,
      'Guest trying to cancel session',
      { client: guestA.client, notifier: null },
    );
    expect(guestAttemptHostCancel.error).toMatch(
      /forbidden|owning studio host/i,
    );

    const anonHostCancel = await anonClient.rpc('host_cancel_session', {
      p_session_id: hostCancelNonRefSessionId,
      p_reason: 'Anon cancel',
    });
    expect(anonHostCancel.error).toBeTruthy();

    // 3. Empty cancellation reason is rejected by RPC
    const emptyReasonRpc = await hostUser.client.rpc('host_cancel_session', {
      p_session_id: hostCancelNonRefSessionId,
      p_reason: '   ',
    });
    expect(emptyReasonRpc.error).toBeTruthy();
    expect(emptyReasonRpc.error?.message).toMatch(/reason is required/i);

    // 4. Owning Host cancels the non_refundable Session with valid reason
    const cancelReason = 'Kiln electrical repair — rescheduling to next week.';
    const mockEmail = createMockEmailTransport();
    const cancelSessionRes = await hostCancelSession(
      hostCancelNonRefSessionId,
      cancelReason,
      mockEmail.transport,
      hostUser.client,
    );

    expect(cancelSessionRes.error).toBeNull();
    expect(cancelSessionRes.bookings).toHaveLength(2);
    expect(cancelSessionRes.notificationsDispatched).toBe(2);
    expect(cancelSessionRes.notificationErrors).toHaveLength(0);

    for (const affected of cancelSessionRes.bookings) {
      expect(affected.status).toBe('cancelled_refund_pending');
      expect(affected.cancelled_at).toBeTruthy();
    }

    // Verify Session row marked cancelled with cancel_reason and booked_seats = 0
    const { data: cancelledSession } = await adminClient
      .from('sessions')
      .select('status, cancel_reason, booked_seats')
      .eq('id', hostCancelNonRefSessionId)
      .single();
    expect(cancelledSession?.status).toBe('cancelled');
    expect(cancelledSession?.cancel_reason).toBe(cancelReason);
    expect(cancelledSession?.booked_seats).toBe(0);

    // Verify both Guests received session_cancelled emails containing the cancellation reason
    expect(mockEmail.sentMessages).toHaveLength(2);
    const recipients = mockEmail.sentMessages.map((m) => m.to).sort();
    expect(recipients).toEqual([guestA.email, guestB.email].sort());
    for (const msg of mockEmail.sentMessages) {
      expect(msg.subject).toContain('Weekend Raku Firing (Non-refundable)');
      expect(msg.text).toContain(cancelReason);
      expect(msg.tags).toEqual([{ name: 'event', value: 'session_cancelled' }]);
    }

    // Verify Guest A can still fetch their booking with Session details after Session is cancelled
    const guestABookings = await fetchMyBookings(guestA.client);
    expect(guestABookings.error).toBeNull();
    const cancelledBookingView = guestABookings.bookings.find(
      (b) => b.id === bookingAId,
    );
    expect(cancelledBookingView?.dbStatus).toBe('cancelled_refund_pending');

    // Verify cancelled Session blocks new bookings
    const slipC = await uploadSlipFor(guestC, 't8-after-cancel.png');
    const blockedBooking = await createPaidBooking(
      {
        sessionId: hostCancelNonRefSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Ken Guest C',
        guestContact: '083-999-0000',
        transferSlipPath: slipC,
      },
      { client: guestC.client, notifier: null },
    );
    expect(blockedBooking.booking).toBeNull();
    expect(blockedBooking.error).toMatch(/no longer open|sold out/i);

    // Verify cancelling an already-cancelled Session fails cleanly
    const repeatSessionCancel = await hostCancelSession(
      hostCancelNonRefSessionId,
      'Duplicate cancel',
      { client: hostUser.client, notifier: null },
    );
    expect(repeatSessionCancel.error).toMatch(/already been cancelled/i);

    // 5. Host cancels a free (฿0) Session -> affected free booking transitions to 'cancelled' (not refund pending)
    const freeGuestRes = await createFreeBooking(
      {
        sessionId: hostCancelFreeSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Ken Guest C',
        guestContact: '083-999-0000',
      },
      guestC.client,
    );
    expect(freeGuestRes.error).toBeNull();
    const freeGuestBookingId = freeGuestRes.booking!.id;
    createdBookingIds.push(freeGuestBookingId);

    const mockFreeEmail = createMockEmailTransport();
    const cancelFreeSessionRes = await hostCancelSession(
      hostCancelFreeSessionId,
      'Heavy rainstorm in Ekkamai',
      mockFreeEmail.transport,
      hostUser.client,
    );
    expect(cancelFreeSessionRes.error).toBeNull();
    expect(cancelFreeSessionRes.bookings).toHaveLength(1);
    expect(cancelFreeSessionRes.bookings[0].id).toBe(freeGuestBookingId);
    expect(cancelFreeSessionRes.bookings[0].status).toBe('cancelled');
    expect(cancelFreeSessionRes.notificationsDispatched).toBe(1);
    expect(mockFreeEmail.sentMessages[0].to).toBe(guestC.email);
    expect(mockFreeEmail.sentMessages[0].text).toContain(
      'Heavy rainstorm in Ekkamai',
    );

    // 6. Host marks Booking A (`cancelled_refund_pending`) as Refunded
    // First verify non-owner Host, Guest, and anon are blocked
    const rivalMarkRefunded = await hostMarkBookingRefunded(bookingAId, {
      client: otherHostUser.client,
      notifier: null,
    });
    expect(rivalMarkRefunded.booking).toBeNull();
    expect(rivalMarkRefunded.error).toMatch(/forbidden|owning studio host/i);

    const guestMarkRefunded = await hostMarkBookingRefunded(bookingAId, {
      client: guestA.client,
      notifier: null,
    });
    expect(guestMarkRefunded.booking).toBeNull();
    expect(guestMarkRefunded.error).toMatch(/forbidden|owning studio host/i);

    const anonMarkRefunded = await anonClient.rpc(
      'host_mark_booking_refunded',
      {
        p_booking_id: bookingAId,
      },
    );
    expect(anonMarkRefunded.error).toBeTruthy();

    // Owning Host marks refunded -> status = 'refunded', refunded_at set, booking_refunded email sent to Guest A
    const mockRefundEmail = createMockEmailTransport();
    const refundRes = await hostMarkBookingRefunded(
      bookingAId,
      mockRefundEmail.transport,
      hostUser.client,
    );
    expect(refundRes.error).toBeNull();
    expect(refundRes.booking?.status).toBe('refunded');
    expect(refundRes.booking?.refunded_at).toBeTruthy();
    expect(refundRes.notificationDispatched).toBe(true);
    expect(refundRes.notificationError).toBeNull();

    expect(mockRefundEmail.sentMessages).toHaveLength(1);
    const refundMsg = mockRefundEmail.sentMessages[0];
    expect(refundMsg.to).toBe(guestA.email);
    expect(refundMsg.subject).toContain('Weekend Raku Firing (Non-refundable)');
    expect(refundMsg.text).toContain('฿1,800');
    expect(refundMsg.text).toContain(refundRes.booking!.ticket_code);
    expect(refundMsg.tags).toEqual([
      { name: 'event', value: 'booking_refunded' },
    ]);

    // Calling mark refunded again on an already-refunded or free-cancelled booking fails cleanly
    const repeatRefund = await hostMarkBookingRefunded(bookingAId, {
      client: hostUser.client,
      notifier: null,
    });
    expect(repeatRefund.booking).toBeNull();
    expect(repeatRefund.error).toMatch(/pending refund/i);

    const freeRefundAttempt = await hostMarkBookingRefunded(
      freeGuestBookingId,
      { client: hostUser.client, notifier: null },
    );
    expect(freeRefundAttempt.booking).toBeNull();
    expect(freeRefundAttempt.error).toMatch(/pending refund/i);
  });
});
