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
  createPaidBooking,
  createTransferSlipSignedUrl,
  fetchBookingById,
  fetchMyBookings,
  TRANSFER_SLIPS_BUCKET,
  uploadTransferSlip,
} from '../../src/services/bookingsService';
import { getBookingStatusDisplay } from '../../src/services/bookingDisplay';
import {
  addHostWalkInGuest,
  approveHostBooking,
  checkInHostBooking,
  fetchHostStudioBookingSummaries,
  fetchListingBookingsForHost,
  rejectHostBooking,
  sendOverdueSlipReminder,
} from '../../src/services/hostGuestsService';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeSlipBlob(mime = 'image/png'): Blob {
  return new Blob([TINY_PNG_BYTES], { type: mime });
}

describe('T7 (#45): Host Slip Verification, Guest List, Check-In, Overdue Slips & Walk-in Guests', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);

  let hostUser: TestUserContext;
  let otherHostUser: TestUserContext;
  let adminUser: TestUserContext;
  let studioId = '';

  const uploadedSlipPaths: string[] = [];
  const createdBookingIds: string[] = [];

  beforeAll(async () => {
    hostUser = await registry.createUser({
      label: 't7-host',
      displayName: 'Talad Noi Print Host',
    });
    otherHostUser = await registry.createUser({
      label: 't7-other-host',
      displayName: 'Rival Studio Host',
    });
    adminUser = await registry.createUser({
      label: 't7-admin',
      displayName: 'T7 Platform Admin',
      isAdmin: true,
    });

    studioId = await createStudio(hostUser, {
      approvedBy: adminUser,
      overrides: {
        name: 'Talad Noi Printmaking Collective',
        primary_neighborhood: 'Talad Noi',
      },
    });
    await createStudio(otherHostUser, {
      approvedBy: adminUser,
      overrides: { name: 'Unrelated Rival Studio' },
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

  // Paid Listing (900 adult, 500 youth) with one Session per entry, on the shared Studio
  async function createListingWithSessions(
    sessions: { capacity: number; status?: string }[],
  ) {
    const listing = await createListing(hostUser.client, studioId, {
      title: 'Talad Noi Woodblock Tote Print',
      neighborhood: 'Talad Noi',
      meeting_point: 'Soi Wanit 2 Courtyard',
      price: 900,
      youth_allowed: true,
      youth_price: 500,
      max_group_size: 5,
      promptpay_qr_url: 'https://example.com/talad-noi-promptpay.png',
      promptpay_account_name: 'Talad Noi Print Collective',
      promptpay_id: '089-777-8888',
    });
    const sessionIds: string[] = [];
    for (const [index, session] of sessions.entries()) {
      sessionIds.push(
        await createSession(hostUser.client, listing.id, {
          ...futureIsoRange(3 + index, 4, 2),
          ...session,
        }),
      );
    }
    return { listingId: listing.id, sessionIds };
  }

  const newGuest = (label: string, displayName: string) =>
    registry.createUser({ label: `t7-${label}`, displayName });

  async function submitPending(
    guest: TestUserContext,
    sessionId: string,
    options: { adults?: number; youths?: number; guestName?: string } = {},
  ) {
    const slip = await uploadTransferSlip(
      guest.id,
      makeSlipBlob('image/png'),
      'guest-slip.png',
      guest.client,
    );
    expect(slip.error).toBeNull();
    uploadedSlipPaths.push(slip.path!);

    const created = await createPaidBooking(
      {
        sessionId,
        adults: options.adults ?? 2,
        youths: options.youths ?? 1,
        guestName: options.guestName ?? 'Nok Guest A',
        guestContact: '081-999-0001 / @nok_bkk',
        transferSlipPath: slip.path!,
        guestNote: 'Bringing my niece',
      },
      { client: guest.client, notifier: null },
    );
    expect(created.error).toBeNull();
    expect(created.booking).toBeTruthy();
    createdBookingIds.push(created.booking!.id);
    return { bookingId: created.booking!.id, slipPath: slip.path! };
  }

  async function approvePending(bookingId: string) {
    const approved = await approveHostBooking(bookingId, {
      client: hostUser.client,
      notifier: null,
    });
    expect(approved.error).toBeNull();
  }

  async function addWalkIn(
    sessionId: string,
    overrides: Partial<Parameters<typeof addHostWalkInGuest>[0]> = {},
  ) {
    const result = await addHostWalkInGuest(
      {
        sessionId,
        guestName: 'Somchai Walk-in',
        guestContact: '089-444-5555',
        adults: 1,
        youths: 0,
        checkInNow: false,
        ...overrides,
      },
      hostUser.client,
    );
    if (result.booking) createdBookingIds.push(result.booking.id);
    return result;
  }

  async function backdateBooking(bookingId: string) {
    const thirteenHoursAgo = new Date(
      Date.now() - 13 * 60 * 60 * 1000,
    ).toISOString();
    const { error } = await adminClient
      .from('bookings')
      .update({ created_at: thirteenHoursAgo })
      .eq('id', bookingId);
    expect(error).toBeNull();
  }

  async function sessionSeats(sessionId: string) {
    const { data } = await adminClient
      .from('sessions')
      .select('booked_seats, capacity, status')
      .eq('id', sessionId)
      .single();
    return data;
  }

  it('shows the Host a Pending Verification booking in the Guest List and a signed Transfer Slip URL', async () => {
    const guestA = await newGuest('guest-a', 'Nok Guest A');
    const {
      listingId,
      sessionIds: [sessionId],
    } = await createListingWithSessions([{ capacity: 5 }]);
    const { bookingId, slipPath } = await submitPending(guestA, sessionId);

    const hostListBefore = await fetchListingBookingsForHost(listingId, {
      client: hostUser.client,
    });
    expect(hostListBefore.error).toBeNull();
    const guestARow = hostListBefore.bookings.find((b) => b.id === bookingId);
    expect(guestARow).toBeTruthy();
    expect(guestARow?.dbStatus).toBe('pending_verification');
    expect(guestARow?.guestProfileEmail).toBe(guestA.email);
    expect(guestARow?.isOverdueSlip).toBe(false);
    expect(guestARow?.transferSlipPath).toBe(slipPath);

    const signedRes = await createTransferSlipSignedUrl(
      guestARow!.transferSlipPath!,
      120,
      hostUser.client,
    );
    expect(signedRes.error).toBeNull();
    expect(signedRes.signedUrl).toContain('token=');
  });

  it('approves a booking: confirmed, seats stay held, booking_approved sent, Guest sees the Ticket', async () => {
    const guestA = await newGuest('guest-a', 'Nok Guest A');
    const {
      sessionIds: [sessionId],
    } = await createListingWithSessions([{ capacity: 5 }]);
    const { bookingId } = await submitPending(guestA, sessionId);

    const notified = createInMemoryNotifier();
    const approveRes = await approveHostBooking(
      bookingId,
      { notifier: notified.notifier },
      hostUser.client,
    );
    expect(approveRes.error).toBeNull();
    expect(approveRes.booking?.status).toBe('confirmed');
    const approveNotification = await approveRes.notification;
    expect(approveNotification?.dispatched).toBe(true);
    expect(approveNotification?.error).toBeNull();

    const sessionAfterApprove = await sessionSeats(sessionId);
    expect(sessionAfterApprove?.booked_seats).toBe(3);
    expect(sessionAfterApprove?.status).toBe('open');

    expect(notified.sent).toHaveLength(1);
    expect(notified.sent[0].event).toBe('booking_approved');
    expect(notified.sent[0].booking.id).toBe(approveRes.booking!.id);
    expect(notified.sent[0].booking.ticket_code).toBe(
      approveRes.booking!.ticket_code,
    );

    const guestView = await fetchBookingById(bookingId, guestA.client);
    expect(guestView.error).toBeNull();
    expect(guestView.booking?.dbStatus).toBe('confirmed');
    expect(getBookingStatusDisplay(guestView.booking!).isTicketIssued).toBe(
      true,
    );
  });

  it('checks in a confirmed Guest with a checked_in_at timestamp', async () => {
    const guestA = await newGuest('guest-a', 'Nok Guest A');
    const {
      sessionIds: [sessionId],
    } = await createListingWithSessions([
      { capacity: 5, ...futureIsoRange(0, 2) },
    ]);
    const { bookingId } = await submitPending(guestA, sessionId);
    await approvePending(bookingId);

    const checkInRes = await checkInHostBooking(bookingId, hostUser.client);
    expect(checkInRes.error).toBeNull();
    expect(checkInRes.booking?.status).toBe('checked_in');
    expect(checkInRes.booking?.checked_in_at).toBeTruthy();
  });

  it('fails cleanly when re-checking-in or approving a checked_in booking', async () => {
    const guestA = await newGuest('guest-a', 'Nok Guest A');
    const {
      sessionIds: [sessionId],
    } = await createListingWithSessions([
      { capacity: 5, ...futureIsoRange(0, 2) },
    ]);
    const { bookingId } = await submitPending(guestA, sessionId);
    await approvePending(bookingId);
    const checkInRes = await checkInHostBooking(bookingId, hostUser.client);
    expect(checkInRes.error).toBeNull();

    const repeatCheckIn = await checkInHostBooking(bookingId, hostUser.client);
    expect(repeatCheckIn.booking).toBeNull();
    expect(repeatCheckIn.error).toMatch(/only confirmed bookings/i);

    const repeatApprove = await approveHostBooking(bookingId, {
      client: hostUser.client,
      notifier: null,
    });
    expect(repeatApprove.booking).toBeNull();
    expect(repeatApprove.error).toMatch(/only pending verification/i);
  });

  describe('rejecting a booking on a full Session (cap 2)', () => {
    let guestB: TestUserContext;
    let sessionId = '';
    let bookingId = '';

    beforeEach(async () => {
      guestB = await newGuest('guest-b', 'Ton Guest B');
      ({
        sessionIds: [sessionId],
      } = await createListingWithSessions([{ capacity: 2 }]));
      ({ bookingId } = await submitPending(guestB, sessionId, {
        adults: 2,
        youths: 0,
        guestName: 'Ton Guest B',
      }));
    });

    const rejectionReason = 'Transfer amount was ฿900 instead of ฿1,800.';

    it('rejects with a reason, releases held seats, reopens the full Session and emails the Guest', async () => {
      const fullSession = await sessionSeats(sessionId);
      expect(fullSession?.booked_seats).toBe(2);
      expect(fullSession?.status).toBe('full');

      const notified = createInMemoryNotifier();
      const rejectRes = await rejectHostBooking(
        bookingId,
        rejectionReason,
        { notifier: notified.notifier },
        hostUser.client,
      );
      expect(rejectRes.error).toBeNull();
      expect(rejectRes.booking?.status).toBe('rejected');
      expect(rejectRes.booking?.rejection_reason).toBe(rejectionReason);
      expect((await rejectRes.notification)?.dispatched).toBe(true);

      const reopenedSession = await sessionSeats(sessionId);
      expect(reopenedSession?.booked_seats).toBe(0);
      expect(reopenedSession?.status).toBe('open');

      expect(notified.sent).toHaveLength(1);
      expect(notified.sent[0].event).toBe('booking_rejected');
      expect(notified.sent[0].booking.id).toBe(rejectRes.booking!.id);
      expect(notified.sent[0].booking.rejection_reason).toBe(rejectionReason);
    });

    it('requires a rejection reason when calling the RPC directly', async () => {
      const emptyReasonRpc = await hostUser.client.rpc('host_reject_booking', {
        p_booking_id: bookingId,
        p_reason: '   ',
      });
      expect(emptyReasonRpc.error).toBeTruthy();
      expect(emptyReasonRpc.error?.message).toMatch(/reason is required/i);
    });

    it('shows the rejection reason to the Guest on My Bookings', async () => {
      const rejectRes = await rejectHostBooking(bookingId, rejectionReason, {
        client: hostUser.client,
        notifier: null,
      });
      expect(rejectRes.error).toBeNull();

      const guestBBookings = await fetchMyBookings(guestB.client);
      const rejectedInList = guestBBookings.bookings.find(
        (b) => b.id === bookingId,
      );
      expect(rejectedInList?.dbStatus).toBe('rejected');
      expect(rejectedInList?.rejectionReason).toBe(rejectionReason);
      expect(rejectedInList?.status).toBe('cancelled');
    });

    it('keeps a Rejected booking terminal: no approve, re-reject or check-in', async () => {
      const rejectRes = await rejectHostBooking(bookingId, rejectionReason, {
        client: hostUser.client,
        notifier: null,
      });
      expect(rejectRes.error).toBeNull();

      const approveRejected = await approveHostBooking(bookingId, {
        client: hostUser.client,
        notifier: null,
      });
      expect(approveRejected.booking).toBeNull();
      expect(approveRejected.error).toMatch(/only pending verification/i);

      const reReject = await rejectHostBooking(
        bookingId,
        'Duplicate reject attempt',
        { client: hostUser.client, notifier: null },
      );
      expect(reReject.booking).toBeNull();
      expect(reReject.error).toMatch(/only pending verification/i);

      const checkInRejected = await checkInHostBooking(
        bookingId,
        hostUser.client,
      );
      expect(checkInRejected.booking).toBeNull();
      expect(checkInRejected.error).toMatch(/only confirmed bookings/i);
    });

    it('lets the same Guest book again on the reopened Session', async () => {
      const rejectRes = await rejectHostBooking(bookingId, rejectionReason, {
        client: hostUser.client,
        notifier: null,
      });
      expect(rejectRes.error).toBeNull();

      const slipB2 = await uploadTransferSlip(
        guestB.id,
        makeSlipBlob('image/png'),
        'guest-b-slip-2.png',
        guestB.client,
      );
      expect(slipB2.error).toBeNull();
      uploadedSlipPaths.push(slipB2.path!);

      const freshBooking = await createPaidBooking(
        {
          sessionId,
          adults: 2,
          youths: 0,
          guestName: 'Ton Guest B',
          guestContact: '082-555-6666',
          transferSlipPath: slipB2.path!,
        },
        { client: guestB.client, notifier: null },
      );
      expect(freshBooking.error).toBeNull();
      expect(freshBooking.booking?.status).toBe('pending_verification');
      createdBookingIds.push(freshBooking.booking!.id);

      const reheldSession = await sessionSeats(sessionId);
      expect(reheldSession?.booked_seats).toBe(2);
      expect(reheldSession?.status).toBe('full');
    });
  });

  describe('overdue Pending Verification slips', () => {
    let listingId = '';
    let pendingId = '';

    beforeEach(async () => {
      const guestA = await newGuest('guest-a', 'Nok Guest A');
      const guestB = await newGuest('guest-b', 'Ton Guest B');
      let sessionIds: string[];
      ({ listingId, sessionIds } = await createListingWithSessions([
        { capacity: 5, ...futureIsoRange(0, 2) },
        { capacity: 2 },
      ]));
      // A checked-in booking of 3 seats on the same Listing, for the dashboard seat count
      const checkedIn = await submitPending(guestA, sessionIds[0]);
      await approvePending(checkedIn.bookingId);
      const checkInRes = await checkInHostBooking(
        checkedIn.bookingId,
        hostUser.client,
      );
      expect(checkInRes.error).toBeNull();

      ({ bookingId: pendingId } = await submitPending(guestB, sessionIds[1], {
        adults: 2,
        youths: 0,
        guestName: 'Ton Guest B',
      }));
      await backdateBooking(pendingId);
    });

    async function overdueRow() {
      const listRes = await fetchListingBookingsForHost(listingId, {
        client: hostUser.client,
      });
      expect(listRes.error).toBeNull();
      return listRes.bookings.find((b) => b.id === pendingId);
    }

    it('flags slips older than 12 hours as overdue in the Guest List', async () => {
      const row = await overdueRow();
      expect(row).toBeTruthy();
      expect(row?.isOverdueSlip).toBe(true);
    });

    it('reports pending, overdue and checked-in counts in the dashboard summary', async () => {
      const summaryRes = await fetchHostStudioBookingSummaries(studioId, {
        client: hostUser.client,
      });
      expect(summaryRes.error).toBeNull();
      const listingSummary = summaryRes.summariesByListingId[listingId];
      expect(listingSummary?.pendingSlipsCount).toBe(1);
      expect(listingSummary?.overdueSlipsCount).toBe(1);
      expect(listingSummary?.checkedInSeats).toBe(3);
    });

    it('dispatches a slip_overdue reminder to the Host', async () => {
      const row = await overdueRow();
      const notified = createInMemoryNotifier();
      const reminderRes = await sendOverdueSlipReminder(
        row!,
        { notifier: notified.notifier },
        hostUser.client,
      );
      expect(reminderRes.error).toBeNull();
      expect(reminderRes.sent).toBe(true);
      expect(notified.sent).toHaveLength(1);
      expect(notified.sent[0].event).toBe('slip_overdue');
      expect(notified.sent[0].booking.id).toBe(row!.id);
    });

    it('skips the reminder when overdueReminderSentAt is already set', async () => {
      const row = await overdueRow();
      const notified = createInMemoryNotifier();
      const duplicateRes = await sendOverdueSlipReminder(
        {
          ...row!,
          overdueReminderSentAt: new Date().toISOString(),
        },
        { notifier: notified.notifier },
        hostUser.client,
      );
      expect(duplicateRes.sent).toBe(false);
      expect(duplicateRes.skipped).toMatch(/already sent/i);
      expect(notified.sent).toHaveLength(0);
    });
  });

  describe('unauthorized users', () => {
    let guestA: TestUserContext;
    let listingId = '';
    let pendingId = '';
    let confirmedId = '';
    let walkInSessionId = '';

    beforeEach(async () => {
      guestA = await newGuest('guest-a', 'Nok Guest A');
      let sessionIds: string[];
      ({ listingId, sessionIds } = await createListingWithSessions([
        { capacity: 5 },
        { capacity: 3 },
      ]));
      walkInSessionId = sessionIds[1];
      ({ bookingId: pendingId } = await submitPending(guestA, sessionIds[0]));

      const tempWalkIn = await addWalkIn(sessionIds[0], {
        guestName: 'Auth Target Guest',
        guestContact: '080-000-0000',
      });
      expect(tempWalkIn.error).toBeNull();
      confirmedId = tempWalkIn.booking!.id;
    });

    it('blocks other Host, Guest and anon from every Host operation RPC', async () => {
      const unauthorizedActors = [
        { name: 'otherHost', client: otherHostUser.client },
        { name: 'guestA', client: guestA.client },
        { name: 'anon', client: anonClient },
      ];

      for (const actor of unauthorizedActors) {
        const approveAttempt = await approveHostBooking(pendingId, {
          client: actor.client,
          notifier: null,
        });
        expect(approveAttempt.booking, `${actor.name} approve`).toBeNull();
        expect(
          approveAttempt.error,
          `${actor.name} approve error`,
        ).toBeTruthy();

        const rejectAttempt = await rejectHostBooking(
          pendingId,
          'Unauthorized reject',
          { client: actor.client, notifier: null },
        );
        expect(rejectAttempt.booking, `${actor.name} reject`).toBeNull();
        expect(rejectAttempt.error, `${actor.name} reject error`).toBeTruthy();

        const checkInAttempt = await checkInHostBooking(
          confirmedId,
          actor.client,
        );
        expect(checkInAttempt.booking, `${actor.name} check-in`).toBeNull();
        expect(
          checkInAttempt.error,
          `${actor.name} check-in error`,
        ).toBeTruthy();

        const walkInAttempt = await addHostWalkInGuest(
          {
            sessionId: walkInSessionId,
            guestName: 'Unauthorized Walk-in',
            guestContact: '080-111-2222',
            adults: 1,
            youths: 0,
          },
          actor.client,
        );
        expect(walkInAttempt.booking, `${actor.name} walk-in`).toBeNull();
        expect(walkInAttempt.error, `${actor.name} walk-in error`).toBeTruthy();
      }
    });

    it('stops another Host from reading the Host bookings or a Guest profile email', async () => {
      const rivalBookings = await fetchListingBookingsForHost(listingId, {
        client: otherHostUser.client,
      });
      expect(rivalBookings.bookings).toEqual([]);

      const { data: rivalProfileRead } = await otherHostUser.client
        .from('profiles')
        .select('id, email')
        .eq('id', guestA.id);
      expect(rivalProfileRead).toEqual([]);
    });
  });

  describe('Walk-in Guests', () => {
    it('adds a confirmed Walk-in with checkInNow false and prices it from the Listing', async () => {
      const {
        sessionIds: [sessionId],
      } = await createListingWithSessions([{ capacity: 3 }]);

      const walkInConfirmed = await addWalkIn(sessionId, {
        adults: 1,
        youths: 1,
        guestNote: 'Paid cash at studio desk',
      });
      expect(walkInConfirmed.error).toBeNull();
      expect(walkInConfirmed.booking).toBeTruthy();

      expect(walkInConfirmed.booking?.is_walk_in).toBe(true);
      expect(walkInConfirmed.booking?.payment_method).toBe('walk_in');
      expect(walkInConfirmed.booking?.guest_user_id).toBeNull();
      expect(walkInConfirmed.booking?.status).toBe('confirmed');
      expect(walkInConfirmed.booking?.checked_in_at).toBeNull();
      expect(walkInConfirmed.booking?.ticket_code).toMatch(/^GS-[A-Z0-9]{5,}$/);
      expect(walkInConfirmed.booking?.seat_count).toBe(2);
      expect(walkInConfirmed.booking?.total).toBe(900 + 500);
    });

    it('rejects an over-capacity Walk-in', async () => {
      const {
        sessionIds: [sessionId],
      } = await createListingWithSessions([{ capacity: 3 }]);
      const first = await addWalkIn(sessionId, { adults: 1, youths: 1 });
      expect(first.error).toBeNull();

      const overCapacity = await addWalkIn(sessionId, {
        guestName: 'Too Many Guests',
        guestContact: '',
        adults: 2,
      });
      expect(overCapacity.booking).toBeNull();
      expect(overCapacity.error).toMatch(/not enough seats/i);
    });

    it('checks in a Walk-in on the final seat and marks the Session full', async () => {
      const {
        sessionIds: [sessionId],
      } = await createListingWithSessions([{ capacity: 3 }]);
      const first = await addWalkIn(sessionId, { adults: 1, youths: 1 });
      expect(first.error).toBeNull();

      const walkInCheckedIn = await addWalkIn(sessionId, {
        guestName: 'Malee Door Check-in',
        guestContact: '@malee_bkk',
        adults: 1,
        checkInNow: true,
      });
      expect(walkInCheckedIn.error).toBeNull();
      expect(walkInCheckedIn.booking).toBeTruthy();

      expect(walkInCheckedIn.booking?.is_walk_in).toBe(true);
      expect(walkInCheckedIn.booking?.payment_method).toBe('walk_in');
      expect(walkInCheckedIn.booking?.status).toBe('checked_in');
      expect(walkInCheckedIn.booking?.checked_in_at).toBeTruthy();
      expect(walkInCheckedIn.booking?.total).toBe(900);

      const fullWalkInSession = await sessionSeats(sessionId);
      expect(fullWalkInSession?.booked_seats).toBe(3);
      expect(fullWalkInSession?.capacity).toBe(3);
      expect(fullWalkInSession?.status).toBe('full');
    });

    it('rejects a Walk-in on a cancelled Session', async () => {
      const {
        sessionIds: [sessionId],
      } = await createListingWithSessions([
        { capacity: 4, status: 'cancelled' },
      ]);

      const cancelledWalkIn = await addWalkIn(sessionId, {
        guestName: 'Cancelled Session Guest',
        guestContact: '',
      });
      expect(cancelledWalkIn.booking).toBeNull();
      expect(cancelledWalkIn.error).toMatch(/cancelled session/i);
    });
  });
});
