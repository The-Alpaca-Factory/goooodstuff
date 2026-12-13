import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
} from './helpers/fixtures';
import { createInMemoryNotifier } from './helpers/inMemoryNotifier';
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

const hoursFromNowRange = (hoursAhead: number, durationHours = 2) =>
  futureIsoRange(0, hoursAhead, durationHours);

describe('T8 (#46): Guest Self-Cancellation, Host Session Cancellation & Refund Tracking', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);

  let hostUser: TestUserContext;
  let otherHostUser: TestUserContext;
  let studioId = '';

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
    const adminUser = await registry.createUser({
      label: 't8-admin',
      displayName: 'T8 Platform Admin',
      isAdmin: true,
    });

    studioId = await createStudio(hostUser, {
      approvedBy: adminUser,
      overrides: {
        name: 'Ekkamai Kiln & Clay',
        primary_neighborhood: 'Ekkamai',
      },
    });
    await createStudio(otherHostUser, {
      approvedBy: adminUser,
      overrides: { name: 'Thonglor Rival Studio' },
    });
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

  const LISTINGS = {
    paid24h: {
      title: 'Ekkamai Wheel Throwing (24h Free Cancel)',
      price: 1200,
      duration_hours: 2,
      cancellation_policy: 'free_24h',
    },
    nonRefundable: {
      title: 'Weekend Raku Firing (Non-refundable)',
      price: 1800,
      duration_hours: 3,
      cancellation_policy: 'non_refundable',
    },
    free: {
      title: 'Free Kiln Unloading Social',
      category: 'Social',
      price: 0,
      duration_hours: 1,
      cancellation_policy: 'free_24h',
    },
  } as const;

  // One Listing of the given kind with one open Session starting `hoursAhead` from now
  async function createListingAndSession(
    kind: keyof typeof LISTINGS,
    hoursAhead: number,
    capacity: number,
  ) {
    const listingOverrides = {
      ...LISTINGS[kind],
      neighborhood: 'Ekkamai',
      meeting_point: 'Ekkamai Soi 10 Kiln House',
      max_group_size: 6,
      promptpay_account_name: 'Ekkamai Kiln & Clay',
      promptpay_id: '081-222-3333',
    };
    const listing = await createListing(
      hostUser.client,
      studioId,
      listingOverrides,
    );
    const sessionId = await createSession(hostUser.client, listing.id, {
      ...hoursFromNowRange(hoursAhead, LISTINGS[kind].duration_hours),
      capacity,
    });
    return { listingId: listing.id, sessionId };
  }

  const newGuest = (label: string, displayName: string) =>
    registry.createUser({ label: `t8-${label}`, displayName });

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

  async function bookPaid(
    guest: TestUserContext,
    sessionId: string,
    options: {
      adults: number;
      guestName: string;
      guestContact: string;
      approve?: boolean;
    },
  ) {
    const slipPath = await uploadSlipFor(guest, 't8-slip.png');
    const res = await createPaidBooking(
      {
        sessionId,
        adults: options.adults,
        youths: 0,
        guestName: options.guestName,
        guestContact: options.guestContact,
        transferSlipPath: slipPath,
      },
      { client: guest.client, notifier: null },
    );
    expect(res.error).toBeNull();
    const bookingId = res.booking!.id;
    createdBookingIds.push(bookingId);
    if (options.approve) {
      const approved = await approveHostBooking(bookingId, {
        client: hostUser.client,
        notifier: null,
      });
      expect(approved.error).toBeNull();
      expect(approved.booking?.status).toBe('confirmed');
    }
    return { bookingId, booking: res.booking! };
  }

  async function bookFree(
    guest: TestUserContext,
    sessionId: string,
    options: { adults: number; guestName: string; guestContact: string },
  ) {
    const res = await createFreeBooking(
      { sessionId, youths: 0, ...options },
      guest.client,
    );
    expect(res.error).toBeNull();
    createdBookingIds.push(res.booking!.id);
    return res.booking!.id;
  }

  async function sessionRow(sessionId: string, columns: string) {
    const { data } = await adminClient
      .from('sessions')
      .select(columns)
      .eq('id', sessionId)
      .single();
    return data as Record<string, unknown> | null;
  }

  async function cancelByHost(sessionId: string, reason: string) {
    const res = await hostCancelSession(sessionId, reason, {
      client: hostUser.client,
      notifier: null,
    });
    expect(res.error).toBeNull();
    return res;
  }

  describe('Guest self-cancellation of a paid free_24h booking', () => {
    const contact = '089-123-4567 / LINE @ploy_bkk';
    let guestA: TestUserContext;
    let sessionId = '';
    let bookingId = '';

    // Guest A fills the 2/2 seats of a Session 60h ahead and the Host approves
    beforeEach(async () => {
      guestA = await newGuest('guest-a', 'Ploy Guest A');
      ({ sessionId } = await createListingAndSession('paid24h', 60, 2));
      ({ bookingId } = await bookPaid(guestA, sessionId, {
        adults: 2,
        guestName: 'Ploy Guest A',
        guestContact: contact,
        approve: true,
      }));
    });

    it('releases seats and reopens the full Session', async () => {
      const fullSession = await sessionRow(sessionId, 'booked_seats, status');
      expect(fullSession?.booked_seats).toBe(2);
      expect(fullSession?.status).toBe('full');

      const cancelRes = await guestCancelBooking(bookingId, {
        client: guestA.client,
        notifier: null,
      });
      expect(cancelRes.error).toBeNull();
      expect(cancelRes.booking?.status).toBe('cancelled_refund_pending');
      expect(cancelRes.booking?.cancelled_at).toBeTruthy();

      const reopenedSession = await sessionRow(
        sessionId,
        'booked_seats, status',
      );
      expect(reopenedSession?.booked_seats).toBe(0);
      expect(reopenedSession?.status).toBe('open');
    });

    it('emails the Host a guest_cancelled event with the Guest contact', async () => {
      const notified = createInMemoryNotifier();
      const cancelRes = await guestCancelBooking(bookingId, {
        client: guestA.client,
        notifier: notified.notifier,
      });
      expect(cancelRes.error).toBeNull();
      expect(cancelRes.notificationDispatched).toBe(true);
      expect(cancelRes.notificationError).toBeNull();

      expect(notified.sent).toHaveLength(1);
      expect(notified.sent[0].event).toBe('guest_cancelled');
      expect(notified.sent[0].booking).toMatchObject({
        id: cancelRes.booking!.id,
        ticket_code: cancelRes.booking!.ticket_code,
        guest_contact: contact,
        total: 2400,
      });
    });

    it('stops an unrelated Guest and anon from cancelling it', async () => {
      const guestB = await newGuest('guest-b', 'Mint Guest B');
      const rivalGuestCancel = await guestCancelBooking(bookingId, {
        client: guestB.client,
        notifier: null,
      });
      expect(rivalGuestCancel.booking).toBeNull();
      expect(rivalGuestCancel.error).toMatch(
        /forbidden|only the booking guest/i,
      );

      const anonCancel = await anonClient.rpc('guest_cancel_booking', {
        p_booking_id: bookingId,
      });
      expect(anonCancel.error).toBeTruthy();
    });

    it('rejects cancelling an already cancelled booking', async () => {
      const first = await guestCancelBooking(bookingId, {
        client: guestA.client,
        notifier: null,
      });
      expect(first.error).toBeNull();

      const repeatCancel = await guestCancelBooking(bookingId, {
        client: guestA.client,
        notifier: null,
      });
      expect(repeatCancel.booking).toBeNull();
      expect(repeatCancel.error).toMatch(/only upcoming bookings/i);
    });
  });

  it('sets a self-cancelled free (฿0) booking to cancelled and releases its seats', async () => {
    const guestA = await newGuest('guest-a', 'Ploy Guest A');
    const { sessionId } = await createListingAndSession('free', 72, 4);
    const freeBookingId = await bookFree(guestA, sessionId, {
      adults: 2,
      guestName: 'Ploy Guest A',
      guestContact: '089-123-4567',
    });

    const freeCancelRes = await guestCancelBooking(freeBookingId, {
      client: guestA.client,
      notifier: null,
    });
    expect(freeCancelRes.error).toBeNull();
    expect(freeCancelRes.booking?.status).toBe('cancelled');
    expect(freeCancelRes.booking?.cancelled_at).toBeTruthy();

    const freeSessionAfter = await sessionRow(
      sessionId,
      'booked_seats, status',
    );
    expect(freeSessionAfter?.booked_seats).toBe(0);
    expect(freeSessionAfter?.status).toBe('open');
  });

  it('rejects Guest cancellation on a snapshotted non_refundable policy even after the Host changes the Listing policy', async () => {
    const guestA = await newGuest('guest-a', 'Ploy Guest A');
    const { listingId, sessionId } = await createListingAndSession(
      'nonRefundable',
      72,
      4,
    );
    const { bookingId, booking } = await bookPaid(guestA, sessionId, {
      adults: 1,
      guestName: 'Ploy Guest A',
      guestContact: '089-123-4567',
      approve: true,
    });
    expect(booking.cancellation_policy_snapshot).toBe('non_refundable');

    const { error: policyUpdateErr } = await hostUser.client
      .from('listings')
      .update({ cancellation_policy: 'free_24h' })
      .eq('id', listingId);
    expect(policyUpdateErr).toBeNull();

    const nonRefCancelAttempt = await guestCancelBooking(bookingId, {
      client: guestA.client,
      notifier: null,
    });
    expect(nonRefCancelAttempt.booking).toBeNull();
    expect(nonRefCancelAttempt.error).toMatch(/non-refundable/i);

    const nonRefSessionAfter = await sessionRow(sessionId, 'booked_seats');
    expect(nonRefSessionAfter?.booked_seats).toBe(1);
  });

  it('rejects Guest cancellation when the Session starts within 24 hours', async () => {
    const guestB = await newGuest('guest-b', 'Mint Guest B');
    const { sessionId } = await createListingAndSession('paid24h', 12, 4);
    const { bookingId } = await bookPaid(guestB, sessionId, {
      adults: 1,
      guestName: 'Mint Guest B',
      guestContact: '082-111-2222',
      approve: true,
    });

    const within24hAttempt = await guestCancelBooking(bookingId, {
      client: guestB.client,
      notifier: null,
    });
    expect(within24hAttempt.booking).toBeNull();
    expect(within24hAttempt.error).toMatch(/24 hours/i);
  });

  it('mirrors the exact server cancellation rules in the UI eligibility helper', () => {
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

  describe('Host session cancellation of a non_refundable Session', () => {
    const cancelReason = 'Kiln electrical repair — rescheduling to next week.';
    let guestA: TestUserContext;
    let guestB: TestUserContext;
    let sessionId = '';
    let bookingAId = '';

    // Guest A confirmed (1 seat, 1,800), Guest B pending_verification (2 seats, 3,600)
    beforeEach(async () => {
      guestA = await newGuest('guest-a', 'Ploy Guest A');
      guestB = await newGuest('guest-b', 'Mint Guest B');
      ({ sessionId } = await createListingAndSession('nonRefundable', 96, 6));
      ({ bookingId: bookingAId } = await bookPaid(guestA, sessionId, {
        adults: 1,
        guestName: 'Ploy Guest A',
        guestContact: '089-123-4567',
        approve: true,
      }));
      await bookPaid(guestB, sessionId, {
        adults: 2,
        guestName: 'Mint Guest B',
        guestContact: '082-111-2222',
      });
    });

    it('blocks a non-owner Host, a Guest and anon from cancelling the Session', async () => {
      const rivalHostCancel = await hostCancelSession(
        sessionId,
        'Unauthorized cancel attempt',
        { client: otherHostUser.client, notifier: null },
      );
      expect(rivalHostCancel.bookings).toHaveLength(0);
      expect(rivalHostCancel.error).toMatch(/forbidden|owning studio host/i);

      const guestAttemptHostCancel = await hostCancelSession(
        sessionId,
        'Guest trying to cancel session',
        { client: guestA.client, notifier: null },
      );
      expect(guestAttemptHostCancel.error).toMatch(
        /forbidden|owning studio host/i,
      );

      const anonHostCancel = await anonClient.rpc('host_cancel_session', {
        p_session_id: sessionId,
        p_reason: 'Anon cancel',
      });
      expect(anonHostCancel.error).toBeTruthy();
    });

    it('rejects an empty cancellation reason', async () => {
      const emptyReasonRpc = await hostUser.client.rpc('host_cancel_session', {
        p_session_id: sessionId,
        p_reason: '   ',
      });
      expect(emptyReasonRpc.error).toBeTruthy();
      expect(emptyReasonRpc.error?.message).toMatch(/reason is required/i);
    });

    it('cancels the Session, overrides the policy for confirmed and pending bookings and emails each Guest', async () => {
      const notified = createInMemoryNotifier();
      const cancelSessionRes = await hostCancelSession(
        sessionId,
        cancelReason,
        { notifier: notified.notifier },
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

      const cancelledSession = await sessionRow(
        sessionId,
        'status, cancel_reason, booked_seats',
      );
      expect(cancelledSession?.status).toBe('cancelled');
      expect(cancelledSession?.cancel_reason).toBe(cancelReason);
      expect(cancelledSession?.booked_seats).toBe(0);

      expect(notified.sent).toHaveLength(2);
      expect(notified.sent.map((n) => n.booking.id).sort()).toEqual(
        cancelSessionRes.bookings.map((b) => b.id).sort(),
      );
      for (const { event, booking } of notified.sent) {
        expect(event).toBe('session_cancelled');
        expect(booking.cancel_reason).toBe(cancelReason);
      }
    });

    it('still shows the Guest their booking with Session details after the Session is cancelled', async () => {
      await cancelByHost(sessionId, cancelReason);

      const guestABookings = await fetchMyBookings(guestA.client);
      expect(guestABookings.error).toBeNull();
      const cancelledBookingView = guestABookings.bookings.find(
        (b) => b.id === bookingAId,
      );
      expect(cancelledBookingView?.dbStatus).toBe('cancelled_refund_pending');
    });

    it('blocks new bookings on the cancelled Session', async () => {
      await cancelByHost(sessionId, cancelReason);

      const guestC = await newGuest('guest-c', 'Ken Guest C');
      const slipC = await uploadSlipFor(guestC, 't8-after-cancel.png');
      const blockedBooking = await createPaidBooking(
        {
          sessionId,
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
    });

    it('fails cleanly when cancelling an already cancelled Session', async () => {
      await cancelByHost(sessionId, cancelReason);

      const repeatSessionCancel = await hostCancelSession(
        sessionId,
        'Duplicate cancel',
        { client: hostUser.client, notifier: null },
      );
      expect(repeatSessionCancel.error).toMatch(/already been cancelled/i);
    });

    it('blocks a non-owner Host, a Guest and anon from marking a booking refunded', async () => {
      await cancelByHost(sessionId, cancelReason);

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
    });

    it('lets the owning Host mark a refund pending booking refunded and emails the Guest', async () => {
      await cancelByHost(sessionId, cancelReason);

      const notifiedRefund = createInMemoryNotifier();
      const refundRes = await hostMarkBookingRefunded(
        bookingAId,
        { notifier: notifiedRefund.notifier },
        hostUser.client,
      );
      expect(refundRes.error).toBeNull();
      expect(refundRes.booking?.status).toBe('refunded');
      expect(refundRes.booking?.refunded_at).toBeTruthy();
      expect(refundRes.notificationDispatched).toBe(true);
      expect(refundRes.notificationError).toBeNull();

      expect(notifiedRefund.sent).toHaveLength(1);
      expect(notifiedRefund.sent[0].event).toBe('booking_refunded');
      expect(notifiedRefund.sent[0].booking).toMatchObject({
        id: refundRes.booking!.id,
        ticket_code: refundRes.booking!.ticket_code,
        total: 1800,
      });
    });

    it('fails cleanly when marking an already refunded booking refunded', async () => {
      await cancelByHost(sessionId, cancelReason);
      const refundRes = await hostMarkBookingRefunded(bookingAId, {
        client: hostUser.client,
        notifier: null,
      });
      expect(refundRes.error).toBeNull();

      const repeatRefund = await hostMarkBookingRefunded(bookingAId, {
        client: hostUser.client,
        notifier: null,
      });
      expect(repeatRefund.booking).toBeNull();
      expect(repeatRefund.error).toMatch(/pending refund/i);
    });
  });

  describe('Host cancellation of a free (฿0) Session', () => {
    let guestC: TestUserContext;
    let sessionId = '';
    let freeGuestBookingId = '';

    beforeEach(async () => {
      guestC = await newGuest('guest-c', 'Ken Guest C');
      ({ sessionId } = await createListingAndSession('free', 96, 4));
      freeGuestBookingId = await bookFree(guestC, sessionId, {
        adults: 1,
        guestName: 'Ken Guest C',
        guestContact: '083-999-0000',
      });
    });

    it('moves the affected free booking to cancelled and emails the Guest', async () => {
      const notifiedFree = createInMemoryNotifier();
      const cancelFreeSessionRes = await hostCancelSession(
        sessionId,
        'Heavy rainstorm in Ekkamai',
        { notifier: notifiedFree.notifier },
        hostUser.client,
      );
      expect(cancelFreeSessionRes.error).toBeNull();
      expect(cancelFreeSessionRes.bookings).toHaveLength(1);
      expect(cancelFreeSessionRes.bookings[0].id).toBe(freeGuestBookingId);
      expect(cancelFreeSessionRes.bookings[0].status).toBe('cancelled');
      expect(cancelFreeSessionRes.notificationsDispatched).toBe(1);
      expect(notifiedFree.sent).toHaveLength(1);
      expect(notifiedFree.sent[0].event).toBe('session_cancelled');
      expect(notifiedFree.sent[0].booking.id).toBe(freeGuestBookingId);
      expect(notifiedFree.sent[0].booking.cancel_reason).toBe(
        'Heavy rainstorm in Ekkamai',
      );
    });

    it('fails cleanly when marking a free-cancelled booking refunded', async () => {
      await cancelByHost(sessionId, 'Heavy rainstorm in Ekkamai');

      const freeRefundAttempt = await hostMarkBookingRefunded(
        freeGuestBookingId,
        { client: hostUser.client, notifier: null },
      );
      expect(freeRefundAttempt.booking).toBeNull();
      expect(freeRefundAttempt.error).toMatch(/pending refund/i);
    });
  });
});
