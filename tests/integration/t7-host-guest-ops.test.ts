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
  createPaidBooking,
  createTransferSlipSignedUrl,
  fetchBookingById,
  fetchMyBookings,
  getBookingStatusDisplay,
  TRANSFER_SLIPS_BUCKET,
  uploadTransferSlip,
} from '../../src/services/bookingsService';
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

describe('T7 (#45): Host Slip Verification, Guest List, Check-In, Overdue Slips & Walk-in Guests', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = crypto.randomBytes(4).toString('hex');

  let hostUser: TestUserContext;
  let otherHostUser: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let adminUser: TestUserContext;

  let studioId = '';
  let otherStudioId = '';
  let listingId = '';
  const listingSlug = `t7-${runSuffix}-bangkok-woodblock`;

  let approveSessionId = ''; // cap 5
  let rejectSessionId = ''; // cap 2 (fills completely, then reopens on reject)
  let walkInSessionId = ''; // cap 3
  let cancelledSessionId = ''; // cancelled session

  let guestABookingId = '';
  let guestBBookingId = '';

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
    guestA = await registry.createUser({
      label: 't7-guest-a',
      displayName: 'Nok Guest A',
    });
    guestB = await registry.createUser({
      label: 't7-guest-b',
      displayName: 'Ton Guest B',
    });
    adminUser = await registry.createUser({
      label: 't7-admin',
      displayName: 'T7 Platform Admin',
      isAdmin: true,
    });

    // Primary Host Studio (approved)
    const { data: studio, error: studioErr } = await hostUser.client
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: 'Talad Noi Printmaking Collective',
        bio: 'Linocut & woodblock printing in old-town Bangkok.',
        primary_neighborhood: 'Talad Noi',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();

    if (studioErr || !studio) {
      throw new Error(`Setup primary studio failed: ${studioErr?.message}`);
    }
    studioId = studio.id;

    // Secondary unrelated Host Studio (approved)
    const { data: otherStudio, error: otherStudioErr } =
      await otherHostUser.client
        .from('studios')
        .insert({
          owner_id: otherHostUser.id,
          name: 'Unrelated Rival Studio',
          bio: 'Different studio for authorization isolation tests.',
          primary_neighborhood: 'Ari',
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

    // Paid Listing (฿900 adult, ฿500 youth)
    const { data: listing, error: listingErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: 'Talad Noi Woodblock Tote Print',
        tagline: 'Carve and hand-press your own Thai motif tote bag.',
        category: 'Craft',
        neighborhood: 'Talad Noi',
        meeting_point: 'Soi Wanit 2 Courtyard',
        price: 900,
        youth_allowed: true,
        youth_price: 500,
        duration_hours: 2,
        max_group_size: 5,
        cancellation_policy: 'free_24h',
        promptpay_qr_url: 'https://example.com/talad-noi-promptpay.png',
        promptpay_account_name: 'Talad Noi Print Collective',
        promptpay_id: '089-777-8888',
        status: 'published',
      })
      .select('id')
      .single();

    if (listingErr || !listing) {
      throw new Error(`Setup listing failed: ${listingErr?.message}`);
    }
    listingId = listing.id;

    const r1 = futureIsoRange(3, 4, 2);
    const r2 = futureIsoRange(4, 4, 2);
    const r3 = futureIsoRange(5, 4, 2);
    const r4 = futureIsoRange(6, 4, 2);

    const { data: sessions, error: sessionsErr } = await hostUser.client
      .from('sessions')
      .insert([
        {
          listing_id: listingId,
          starts_at: r1.starts_at,
          ends_at: r1.ends_at,
          capacity: 5,
          status: 'open',
        },
        {
          listing_id: listingId,
          starts_at: r2.starts_at,
          ends_at: r2.ends_at,
          capacity: 2,
          status: 'open',
        },
        {
          listing_id: listingId,
          starts_at: r3.starts_at,
          ends_at: r3.ends_at,
          capacity: 3,
          status: 'open',
        },
        {
          listing_id: listingId,
          starts_at: r4.starts_at,
          ends_at: r4.ends_at,
          capacity: 4,
          status: 'cancelled',
        },
      ])
      .select('id, capacity, status');

    if (sessionsErr || !sessions || sessions.length !== 4) {
      throw new Error(`Setup sessions failed: ${sessionsErr?.message}`);
    }

    approveSessionId = sessions.find(
      (s) => s.capacity === 5 && s.status === 'open',
    )!.id;
    rejectSessionId = sessions.find(
      (s) => s.capacity === 2 && s.status === 'open',
    )!.id;
    walkInSessionId = sessions.find(
      (s) => s.capacity === 3 && s.status === 'open',
    )!.id;
    cancelledSessionId = sessions.find((s) => s.status === 'cancelled')!.id;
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

  it('allows Host to inspect signed Transfer Slip, approve booking (unlocking Ticket + emailing Guest), and check in Guest', async () => {
    // 1. Guest A uploads Transfer Slip and submits Pending Verification booking (2 adults + 1 youth = 3 seats)
    const slipUpload = await uploadTransferSlip(
      makeSlipBlob('image/png'),
      'guest-a-slip.png',
      guestA.client,
    );
    expect(slipUpload.error).toBeNull();
    uploadedSlipPaths.push(slipUpload.path!);

    const createRes = await createPaidBooking(
      {
        sessionId: approveSessionId,
        adults: 2,
        youths: 1,
        guestName: 'Nok Guest A',
        guestContact: '081-999-0001 / @nok_bkk',
        transferSlipPath: slipUpload.path!,
        guestNote: 'Bringing my niece',
      },
      { client: guestA.client, notifier: null },
    );
    expect(createRes.error).toBeNull();
    expect(createRes.booking).toBeTruthy();
    guestABookingId = createRes.booking!.id;
    createdBookingIds.push(guestABookingId);

    // 2. Host fetches listing Guest List (joined with sessions + guest profiles.email)
    const hostListBefore = await fetchListingBookingsForHost(listingId, {
      client: hostUser.client,
    });
    expect(hostListBefore.error).toBeNull();
    const guestARow = hostListBefore.bookings.find(
      (b) => b.id === guestABookingId,
    );
    expect(guestARow).toBeTruthy();
    expect(guestARow?.dbStatus).toBe('pending_verification');
    expect(guestARow?.guestProfileEmail).toBe(guestA.email);
    expect(guestARow?.isOverdueSlip).toBe(false);
    expect(guestARow?.transferSlipPath).toBe(slipUpload.path);

    // 3. Host generates short-lived signed URL for Guest A's Transfer Slip
    const signedRes = await createTransferSlipSignedUrl(
      guestARow!.transferSlipPath!,
      120,
      hostUser.client,
    );
    expect(signedRes.error).toBeNull();
    expect(signedRes.signedUrl).toContain('token=');

    // 4. Host approves booking -> status = confirmed, seats stay held, booking_approved email sent to Guest A
    const mockEmail = createMockEmailTransport();
    const approveRes = await approveHostBooking(
      guestABookingId,
      mockEmail.transport,
      hostUser.client,
    );
    expect(approveRes.error).toBeNull();
    expect(approveRes.booking?.status).toBe('confirmed');
    const approveNotification = await approveRes.notification;
    expect(approveNotification?.dispatched).toBe(true);
    expect(approveNotification?.error).toBeNull();

    // Verify booked_seats remained held at 3
    const { data: sessionAfterApprove } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', approveSessionId)
      .single();
    expect(sessionAfterApprove?.booked_seats).toBe(3);
    expect(sessionAfterApprove?.status).toBe('open');

    // Verify booking_approved email payload sent to Guest A
    expect(mockEmail.sentMessages).toHaveLength(1);
    const approvedEmail = mockEmail.sentMessages[0];
    expect(approvedEmail.to).toBe(guestA.email);
    expect(approvedEmail.subject).toContain('Talad Noi Woodblock Tote Print');
    expect(approvedEmail.text).toContain(approveRes.booking!.ticket_code);
    expect(approvedEmail.text).toContain('Soi Wanit 2 Courtyard');
    expect(approvedEmail.tags).toEqual([
      { name: 'event', value: 'booking_approved' },
    ]);

    // 5. Guest A now sees Confirmed Ticket with QR unlocked
    const guestView = await fetchBookingById(guestABookingId, guestA.client);
    expect(guestView.error).toBeNull();
    expect(guestView.booking?.dbStatus).toBe('confirmed');
    expect(getBookingStatusDisplay(guestView.booking!).isTicketIssued).toBe(
      true,
    );

    // 6. Host checks in Guest A -> status = checked_in with checked_in_at timestamp
    const checkInRes = await checkInHostBooking(
      guestABookingId,
      hostUser.client,
    );
    expect(checkInRes.error).toBeNull();
    expect(checkInRes.booking?.status).toBe('checked_in');
    expect(checkInRes.booking?.checked_in_at).toBeTruthy();

    // 7. Re-checking-in or approving a checked_in booking fails cleanly
    const repeatCheckIn = await checkInHostBooking(
      guestABookingId,
      hostUser.client,
    );
    expect(repeatCheckIn.booking).toBeNull();
    expect(repeatCheckIn.error).toMatch(/only confirmed bookings/i);

    const repeatApprove = await approveHostBooking(guestABookingId, {
      client: hostUser.client,
      notifier: null,
    });
    expect(repeatApprove.booking).toBeNull();
    expect(repeatApprove.error).toMatch(/only pending verification/i);
  });

  it('rejects a Pending Verification booking with reason, releases held seats atomically, reopens a full Session, enforces terminal immutability, and allows Guest to Book Again', async () => {
    // 1. Guest B uploads slip and takes all 2/2 seats on rejectSessionId -> Session becomes 'full'
    const slipB1 = await uploadTransferSlip(
      makeSlipBlob('image/png'),
      'guest-b-slip-1.png',
      guestB.client,
    );
    expect(slipB1.error).toBeNull();
    uploadedSlipPaths.push(slipB1.path!);

    const firstBooking = await createPaidBooking(
      {
        sessionId: rejectSessionId,
        adults: 2,
        youths: 0,
        guestName: 'Ton Guest B',
        guestContact: '082-555-6666',
        transferSlipPath: slipB1.path!,
      },
      { client: guestB.client, notifier: null },
    );
    expect(firstBooking.error).toBeNull();
    guestBBookingId = firstBooking.booking!.id;
    createdBookingIds.push(guestBBookingId);

    const { data: fullSession } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', rejectSessionId)
      .single();
    expect(fullSession?.booked_seats).toBe(2);
    expect(fullSession?.status).toBe('full');

    // 2. Empty rejection reason is rejected both by service and by RPC directly
    const emptyReasonRpc = await hostUser.client.rpc('host_reject_booking', {
      p_booking_id: guestBBookingId,
      p_reason: '   ',
    });
    expect(emptyReasonRpc.error).toBeTruthy();
    expect(emptyReasonRpc.error?.message).toMatch(/reason is required/i);

    // 3. Host rejects with required reason -> terminal 'rejected', seats released, session reopened, email sent
    const rejectionReason = 'Transfer amount was ฿900 instead of ฿1,800.';
    const mockEmail = createMockEmailTransport();
    const rejectRes = await rejectHostBooking(
      guestBBookingId,
      rejectionReason,
      mockEmail.transport,
      hostUser.client,
    );
    expect(rejectRes.error).toBeNull();
    expect(rejectRes.booking?.status).toBe('rejected');
    expect(rejectRes.booking?.rejection_reason).toBe(rejectionReason);
    expect((await rejectRes.notification)?.dispatched).toBe(true);

    // Verify Session atomically decremented to 0 and reopened from 'full' -> 'open'
    const { data: reopenedSession } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', rejectSessionId)
      .single();
    expect(reopenedSession?.booked_seats).toBe(0);
    expect(reopenedSession?.status).toBe('open');

    // Verify booking_rejected email payload
    expect(mockEmail.sentMessages).toHaveLength(1);
    const rejectedEmail = mockEmail.sentMessages[0];
    expect(rejectedEmail.to).toBe(guestB.email);
    expect(rejectedEmail.text).toContain(rejectionReason);
    expect(rejectedEmail.text).toContain(`/listings/${listingSlug}/book`);
    expect(rejectedEmail.tags).toEqual([
      { name: 'event', value: 'booking_rejected' },
    ]);

    // Verify Guest B sees rejection_reason on My Bookings
    const guestBBookings = await fetchMyBookings(guestB.client);
    const rejectedInList = guestBBookings.bookings.find(
      (b) => b.id === guestBBookingId,
    );
    expect(rejectedInList?.dbStatus).toBe('rejected');
    expect(rejectedInList?.rejectionReason).toBe(rejectionReason);
    expect(rejectedInList?.status).toBe('cancelled');

    // 4. Terminal Rejected immutability: cannot approve, re-reject, or check in
    const approveRejected = await approveHostBooking(guestBBookingId, {
      client: hostUser.client,
      notifier: null,
    });
    expect(approveRejected.booking).toBeNull();
    expect(approveRejected.error).toMatch(/only pending verification/i);

    const reReject = await rejectHostBooking(
      guestBBookingId,
      'Duplicate reject attempt',
      { client: hostUser.client, notifier: null },
    );
    expect(reReject.booking).toBeNull();
    expect(reReject.error).toMatch(/only pending verification/i);

    const checkInRejected = await checkInHostBooking(
      guestBBookingId,
      hostUser.client,
    );
    expect(checkInRejected.booking).toBeNull();
    expect(checkInRejected.error).toMatch(/only confirmed bookings/i);

    // 5. Same Guest B can now submit a fresh Pending Verification booking on that reopened Session!
    const slipB2 = await uploadTransferSlip(
      makeSlipBlob('image/png'),
      'guest-b-slip-2.png',
      guestB.client,
    );
    expect(slipB2.error).toBeNull();
    uploadedSlipPaths.push(slipB2.path!);

    const freshBooking = await createPaidBooking(
      {
        sessionId: rejectSessionId,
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

    const { data: reheldSession } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', rejectSessionId)
      .single();
    expect(reheldSession?.booked_seats).toBe(2);
    expect(reheldSession?.status).toBe('full');
  });

  it('flags Pending Verification slips older than 12 hours as overdue, surfaces dashboard counts, and dispatches overdue Host reminders without spam', async () => {
    // Use the fresh pending booking created on rejectSessionId (last item in createdBookingIds)
    const pendingId = createdBookingIds[createdBookingIds.length - 1];

    // Backdate created_at by 13 hours using service-role client
    const thirteenHoursAgo = new Date(
      Date.now() - 13 * 60 * 60 * 1000,
    ).toISOString();
    const { error: backdateErr } = await adminClient
      .from('bookings')
      .update({ created_at: thirteenHoursAgo })
      .eq('id', pendingId);
    expect(backdateErr).toBeNull();

    // fetchListingBookingsForHost flags it as overdue
    const listRes = await fetchListingBookingsForHost(listingId, {
      client: hostUser.client,
    });
    expect(listRes.error).toBeNull();
    const overdueRow = listRes.bookings.find((b) => b.id === pendingId);
    expect(overdueRow).toBeTruthy();
    expect(overdueRow?.isOverdueSlip).toBe(true);

    // Dashboard studio summary accurately reports pending & overdue counts
    const summaryRes = await fetchHostStudioBookingSummaries(studioId, {
      client: hostUser.client,
    });
    expect(summaryRes.error).toBeNull();
    const listingSummary = summaryRes.summariesByListingId[listingId];
    expect(listingSummary?.pendingSlipsCount).toBe(1);
    expect(listingSummary?.overdueSlipsCount).toBe(1);
    expect(listingSummary?.checkedInSeats).toBe(3);

    // sendOverdueSlipReminder dispatches slip_overdue email to Host
    const mockEmail = createMockEmailTransport();
    const reminderRes = await sendOverdueSlipReminder(
      overdueRow!,
      mockEmail.transport,
      hostUser.client,
    );
    expect(reminderRes.error).toBeNull();
    expect(reminderRes.sent).toBe(true);
    expect(mockEmail.sentMessages).toHaveLength(1);
    expect(mockEmail.sentMessages[0].to).toBe(hostUser.email);
    expect(mockEmail.sentMessages[0].subject).toMatch(/over 12 hours/i);
    expect(mockEmail.sentMessages[0].tags).toEqual([
      { name: 'event', value: 'slip_overdue' },
    ]);

    // Duplicate spam guard: if overdueReminderSentAt is already populated, skip sending
    const duplicateRes = await sendOverdueSlipReminder(
      {
        ...overdueRow!,
        overdueReminderSentAt: new Date().toISOString(),
      },
      mockEmail.transport,
      hostUser.client,
    );
    expect(duplicateRes.sent).toBe(false);
    expect(duplicateRes.skipped).toMatch(/already sent/i);
    expect(mockEmail.sentMessages).toHaveLength(1);
  });

  it('blocks unauthorized users (other Host, Guest, and anon) from calling any Host operation RPC', async () => {
    const pendingId = createdBookingIds[createdBookingIds.length - 1];

    // Create a confirmed walk-in first via primary host so we can also test unauthorized check-in
    const tempWalkIn = await addHostWalkInGuest(
      {
        sessionId: approveSessionId, // has 3/5 booked -> 2 seats left
        guestName: 'Auth Target Guest',
        guestContact: '080-000-0000',
        adults: 1,
        youths: 0,
        checkInNow: false,
      },
      hostUser.client,
    );
    expect(tempWalkIn.error).toBeNull();
    const confirmedId = tempWalkIn.booking!.id;
    createdBookingIds.push(confirmedId);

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
      expect(approveAttempt.error, `${actor.name} approve error`).toBeTruthy();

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
      expect(checkInAttempt.error, `${actor.name} check-in error`).toBeTruthy();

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

    // Other Host also cannot read primary Host's bookings or Guest A's profile email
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

  it('adds Walk-in Guests (both checkInNow: false and checkInNow: true), updates booked_seats/status atomically, and rejects over-capacity or cancelled-session walk-ins', async () => {
    // 1. Walk-in with checkInNow: false (1 adult + 1 youth = 2 seats on walkInSessionId cap 3)
    const walkInConfirmed = await addHostWalkInGuest(
      {
        sessionId: walkInSessionId,
        guestName: 'Somchai Walk-in',
        guestContact: '089-444-5555',
        adults: 1,
        youths: 1,
        guestNote: 'Paid cash at studio desk',
        checkInNow: false,
      },
      hostUser.client,
    );
    expect(walkInConfirmed.error).toBeNull();
    expect(walkInConfirmed.booking).toBeTruthy();
    createdBookingIds.push(walkInConfirmed.booking!.id);

    expect(walkInConfirmed.booking?.is_walk_in).toBe(true);
    expect(walkInConfirmed.booking?.payment_method).toBe('walk_in');
    expect(walkInConfirmed.booking?.guest_user_id).toBeNull();
    expect(walkInConfirmed.booking?.status).toBe('confirmed');
    expect(walkInConfirmed.booking?.checked_in_at).toBeNull();
    expect(walkInConfirmed.booking?.ticket_code).toMatch(/^GS-[A-Z0-9]{5,}$/);
    expect(walkInConfirmed.booking?.seat_count).toBe(2);
    expect(walkInConfirmed.booking?.total).toBe(900 + 500);

    // 2. Over-capacity walk-in (2 more seats when only 1 seat left) must fail cleanly
    const overCapacity = await addHostWalkInGuest(
      {
        sessionId: walkInSessionId,
        guestName: 'Too Many Guests',
        guestContact: '',
        adults: 2,
        youths: 0,
        checkInNow: false,
      },
      hostUser.client,
    );
    expect(overCapacity.booking).toBeNull();
    expect(overCapacity.error).toMatch(/not enough seats/i);

    // 3. Walk-in with checkInNow: true (1 adult = final 3rd seat -> Session becomes 'full')
    const walkInCheckedIn = await addHostWalkInGuest(
      {
        sessionId: walkInSessionId,
        guestName: 'Malee Door Check-in',
        guestContact: '@malee_bkk',
        adults: 1,
        youths: 0,
        checkInNow: true,
      },
      hostUser.client,
    );
    expect(walkInCheckedIn.error).toBeNull();
    expect(walkInCheckedIn.booking).toBeTruthy();
    createdBookingIds.push(walkInCheckedIn.booking!.id);

    expect(walkInCheckedIn.booking?.is_walk_in).toBe(true);
    expect(walkInCheckedIn.booking?.payment_method).toBe('walk_in');
    expect(walkInCheckedIn.booking?.status).toBe('checked_in');
    expect(walkInCheckedIn.booking?.checked_in_at).toBeTruthy();
    expect(walkInCheckedIn.booking?.total).toBe(900);

    const { data: fullWalkInSession } = await adminClient
      .from('sessions')
      .select('booked_seats, capacity, status')
      .eq('id', walkInSessionId)
      .single();
    expect(fullWalkInSession?.booked_seats).toBe(3);
    expect(fullWalkInSession?.capacity).toBe(3);
    expect(fullWalkInSession?.status).toBe('full');

    // 4. Walk-in on a cancelled Session must fail cleanly
    const cancelledWalkIn = await addHostWalkInGuest(
      {
        sessionId: cancelledSessionId,
        guestName: 'Cancelled Session Guest',
        guestContact: '',
        adults: 1,
        youths: 0,
      },
      hostUser.client,
    );
    expect(cancelledWalkIn.booking).toBeNull();
    expect(cancelledWalkIn.error).toMatch(/cancelled session/i);
  });
});
