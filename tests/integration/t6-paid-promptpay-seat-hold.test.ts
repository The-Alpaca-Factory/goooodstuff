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

// Minimal valid 1x1 PNG binary
const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeSlipBlob(mime = 'image/png'): Blob {
  return new Blob([TINY_PNG_BYTES], { type: mime });
}

describe('T6 (#44): Paid Listing PromptPay Checkout, Private Transfer Slip RLS & Atomic Seat Hold', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = uniqueSuffix();

  const studioIds: string[] = [];
  const uploadedSlipPaths: string[] = [];

  const GUESTS = {
    a: 'Mint Guest A',
    b: 'Beam Guest B',
    c: 'Ploy Guest C',
  } as const;

  afterAll(async () => {
    // bookings.session_id uses ON DELETE RESTRICT, so bookings go first
    for (const studioId of studioIds) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }

    if (uploadedSlipPaths.length > 0) {
      await adminClient.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .remove(uploadedSlipPaths);
    }

    await registry.cleanupAll();
  });

  // Paid listing (฿850 adult, ฿450 youth, non_refundable) with a cap 5 session, plus a free listing with a session.
  async function setup() {
    const hostUser = await registry.createUser({
      label: 't6-host',
      displayName: 'Thonglor Clay Studio Host',
    });
    const adminUser = await registry.createUser({
      label: 't6-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });
    const paid = await createBookableSession({
      host: hostUser,
      admin: adminUser,
      studio: { primary_neighborhood: 'Thonglor' },
      listing: {
        neighborhood: 'Thonglor',
        price: 850,
        youth_allowed: true,
        youth_price: 450,
        cancellation_policy: 'non_refundable',
        promptpay_qr_url: 'https://example.com/thonglor-static-promptpay.png',
        promptpay_account_name: 'Thonglor Clay Studio Co.',
        promptpay_id: '081-234-5678',
      },
      session: { ...futureIsoRange(3, 7, 2), capacity: 5 },
    });
    studioIds.push(paid.studioId);

    const freeListing = await createListing(hostUser.client, paid.studioId, {
      neighborhood: 'Thonglor',
      price: 0,
      duration_hours: 1,
    });
    const freeSessionId = await createSession(hostUser.client, freeListing.id, {
      ...futureIsoRange(5, 7, 1),
      capacity: 5,
    });

    return {
      hostUser,
      adminUser,
      studioId: paid.studioId,
      paidListingId: paid.listingId,
      paidSessionId: paid.sessionId,
      freeSessionId,
    };
  }

  function newGuest(letter: keyof typeof GUESTS) {
    return registry.createUser({
      label: `t6-guest-${letter}`,
      displayName: GUESTS[letter],
    });
  }

  async function uploadSlip(guest: TestUserContext, fileName: string) {
    const upload = await uploadTransferSlip(
      guest.id,
      makeSlipBlob('image/png'),
      fileName,
      guest.client,
    );
    if (upload.error || !upload.path) {
      throw new Error(`Setup slip upload failed: ${upload.error}`);
    }
    uploadedSlipPaths.push(upload.path);
    return upload.path;
  }

  async function holdSeats(
    guest: TestUserContext,
    sessionId: string,
    seats: { adults: number; youths: number },
  ) {
    const slipPath = await uploadSlip(guest, 'held-slip.png');
    const res = await createPaidBooking(
      {
        sessionId,
        ...seats,
        guestName: guest.email,
        guestContact: '089-111-2233',
        transferSlipPath: slipPath,
      },
      { client: guest.client, notifier: null },
    );
    if (res.error || !res.booking) {
      throw new Error(`Setup booking failed: ${res.error}`);
    }
    return { slipPath, booking: res.booking };
  }

  it('uploads Transfer Slip to private bucket, creates Pending Verification Booking with immediate Seat Hold, server-computed THB snapshot, and dispatches mocked Host email', async () => {
    const { paidSessionId } = await setup();
    const guestA = await newGuest('a');

    const upload = await uploadTransferSlip(
      guestA.id,
      makeSlipBlob('image/png'),
      'kplus-slip.png',
      guestA.client,
    );
    expect(upload.error).toBeNull();
    expect(upload.path).toBeTruthy();
    expect(upload.path!.startsWith(`${guestA.id}/`)).toBe(true);
    const guestASlipPath = upload.path!;
    uploadedSlipPaths.push(guestASlipPath);

    const notified = createInMemoryNotifier();
    const res = await createPaidBooking(
      {
        sessionId: paidSessionId,
        adults: 2,
        youths: 1,
        guestName: 'Mint Guest A',
        guestContact: '089-111-2233',
        transferSlipPath: guestASlipPath,
        guestNote: 'Excited for matcha bowls!',
      },
      {
        client: guestA.client,
        notifier: notified.notifier,
      },
    );

    expect(res.error).toBeNull();
    expect(res.booking).toBeTruthy();
    expect(res.notificationDispatched).toBe(true);
    expect(res.notificationError).toBeNull();

    const booking = res.booking!;

    // Server-side THB snapshot & Pending Verification status
    expect(booking.status).toBe('pending_verification');
    expect(booking.payment_method).toBe('promptpay');
    expect(booking.transfer_slip_path).toBe(guestASlipPath);
    expect(booking.ticket_code).toMatch(/^GS-[A-Z0-9]{5,}$/);
    expect(booking.adults).toBe(2);
    expect(booking.youths).toBe(1);
    expect(booking.seat_count).toBe(3);
    expect(booking.unit_price_snapshot).toBe(850);
    expect(booking.youth_price_snapshot).toBe(450);
    expect(booking.subtotal).toBe(2 * 850 + 1 * 450);
    expect(booking.total).toBe(2150);
    expect(booking.cancellation_policy_snapshot).toBe('non_refundable');

    // Immediate Seat Hold on public.sessions
    const { data: sessionAfter, error: sessErr } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', paidSessionId)
      .single();

    expect(sessErr).toBeNull();
    expect(sessionAfter?.booked_seats).toBe(3);
    expect(sessionAfter?.status).toBe('open');

    // Profile contact backfilled
    const { data: guestProfile } = await guestA.client
      .from('profiles')
      .select('contact_phone_or_line')
      .eq('id', guestA.id)
      .single();
    expect(guestProfile?.contact_phone_or_line).toBe('089-111-2233');

    // slip_uploaded event sent through the in-memory notifier
    expect(notified.sent).toHaveLength(1);
    expect(notified.sent[0].event).toBe('slip_uploaded');
    expect(notified.sent[0].booking).toMatchObject({
      id: booking.id,
      ticket_code: booking.ticket_code,
      guest_name: 'Mint Guest A',
      total: 2150,
    });

    // Guest A sees Pending Verification under Upcoming, with active check-in QR hidden
    const myRes = await fetchMyBookings(guestA.client);
    expect(myRes.error).toBeNull();
    const listed = myRes.bookings.find((b) => b.id === booking.id);
    expect(listed).toBeTruthy();
    expect(listed?.status).toBe('upcoming');
    expect(listed?.dbStatus).toBe('pending_verification');
    expect(getBookingStatusDisplay(listed!).isTicketIssued).toBe(false);

    const byIdRes = await fetchBookingById(booking.id, guestA.client);
    expect(byIdRes.booking?.dbStatus).toBe('pending_verification');
  });

  it('enforces max 1 active Pending Verification booking per User per Session without holding extra seats', async () => {
    const { paidSessionId, paidListingId, studioId } = await setup();
    const guestA = await newGuest('a');
    await holdSeats(guestA, paidSessionId, { adults: 2, youths: 1 });

    const secondSlip = await uploadTransferSlip(
      guestA.id,
      makeSlipBlob('image/png'),
      'second-slip.png',
      guestA.client,
    );
    expect(secondSlip.error).toBeNull();
    uploadedSlipPaths.push(secondSlip.path!);

    const notified = createInMemoryNotifier();
    const dupRes = await createPaidBooking(
      {
        sessionId: paidSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Mint Guest A',
        guestContact: '089-111-2233',
        transferSlipPath: secondSlip.path!,
      },
      {
        client: guestA.client,
        notifier: notified.notifier,
      },
    );

    expect(dupRes.booking).toBeNull();
    expect(dupRes.error).toMatch(/awaiting host verification/i);
    expect(notified.sent).toHaveLength(0);

    // Verify booked_seats remained 3 (no extra seats held)
    const { data: sessionAfter } = await adminClient
      .from('sessions')
      .select('booked_seats')
      .eq('id', paidSessionId)
      .single();
    expect(sessionAfter?.booked_seats).toBe(3);

    // Also verify DB partial unique index directly blocks duplicate pending_verification row
    const { error: directIdxErr } = await adminClient.from('bookings').insert({
      ticket_code: `GS-DUP${runSuffix.slice(0, 2).toUpperCase()}`,
      session_id: paidSessionId,
      listing_id: paidListingId,
      studio_id: studioId,
      guest_user_id: guestA.id,
      guest_name: 'Mint Guest A',
      guest_contact: '089-111-2233',
      adults: 1,
      youths: 0,
      unit_price_snapshot: 850,
      youth_price_snapshot: 0,
      subtotal: 850,
      total: 850,
      cancellation_policy_snapshot: 'non_refundable',
      payment_method: 'promptpay',
      transfer_slip_path: secondSlip.path!,
      status: 'pending_verification',
    });
    expect(directIdxErr).toBeTruthy();
    expect(directIdxErr?.code).toBe('23505');
  });

  describe('private transfer-slips Storage RLS', () => {
    async function setupSlip() {
      const world = await setup();
      const guestA = await newGuest('a');
      const { slipPath } = await holdSeats(guestA, world.paidSessionId, {
        adults: 1,
        youths: 0,
      });
      return { ...world, guestA, guestASlipPath: slipPath };
    }

    it('blocks anon from downloading or signing the slip', async () => {
      const { guestASlipPath } = await setupSlip();

      const anonDownload = await anonClient.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .download(guestASlipPath);
      expect(anonDownload.error).toBeTruthy();
      expect(anonDownload.data).toBeNull();

      const anonSign = await createTransferSlipSignedUrl(
        guestASlipPath,
        60,
        anonClient,
      );
      expect(anonSign.signedUrl).toBeNull();
      expect(anonSign.error).toBeTruthy();
    });

    it('blocks another Guest from downloading, signing or uploading into the slip folder', async () => {
      const { guestA, guestASlipPath } = await setupSlip();
      const guestB = await newGuest('b');

      const guestBDownload = await guestB.client.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .download(guestASlipPath);
      expect(guestBDownload.error).toBeTruthy();
      expect(guestBDownload.data).toBeNull();

      const guestBSign = await createTransferSlipSignedUrl(
        guestASlipPath,
        60,
        guestB.client,
      );
      expect(guestBSign.signedUrl).toBeNull();
      expect(guestBSign.error).toBeTruthy();

      // Guest B cannot upload into Guest A's private folder
      const spoofUpload = await guestB.client.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .upload(
          `${guestA.id}/spoof-${runSuffix}.png`,
          makeSlipBlob('image/png'),
          {
            contentType: 'image/png',
          },
        );
      expect(spoofUpload.error).toBeTruthy();
    });

    it('lets the owning Guest sign and download their own slip', async () => {
      const { guestA, guestASlipPath } = await setupSlip();

      const guestASign = await createTransferSlipSignedUrl(
        guestASlipPath,
        60,
        guestA.client,
      );
      expect(guestASign.error).toBeNull();
      expect(guestASign.signedUrl).toContain('token=');

      const guestADownload = await guestA.client.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .download(guestASlipPath);
      expect(guestADownload.error).toBeNull();
      expect(guestADownload.data).toBeTruthy();
    });

    it("lets the owning Studio Host sign and download the Guest's slip linked via bookings.transfer_slip_path", async () => {
      const { hostUser, guestASlipPath } = await setupSlip();

      const hostSign = await createTransferSlipSignedUrl(
        guestASlipPath,
        60,
        hostUser.client,
      );
      expect(hostSign.error).toBeNull();
      expect(hostSign.signedUrl).toContain('token=');

      const hostDownload = await hostUser.client.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .download(guestASlipPath);
      expect(hostDownload.error).toBeNull();
      expect(hostDownload.data).toBeTruthy();
    });

    it('blocks the owning Studio Host from an unrelated slip that is not attached to any Booking', async () => {
      const { hostUser } = await setupSlip();
      const guestB = await newGuest('b');

      const guestBSlip = await uploadTransferSlip(
        guestB.id,
        makeSlipBlob('image/png'),
        'unattached-slip.png',
        guestB.client,
      );
      expect(guestBSlip.error).toBeNull();
      uploadedSlipPaths.push(guestBSlip.path!);

      const hostReadUnattached = await hostUser.client.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .download(guestBSlip.path!);
      expect(hostReadUnattached.error).toBeTruthy();
      expect(hostReadUnattached.data).toBeNull();
    });

    it('lets an Admin read any transfer slip', async () => {
      const { adminUser, guestASlipPath } = await setupSlip();

      const adminDownload = await adminUser.client.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .download(guestASlipPath);
      expect(adminDownload.error).toBeNull();
      expect(adminDownload.data).toBeTruthy();
    });
  });

  it('serializes concurrent Seat Hold submissions via SELECT ... FOR UPDATE without overbooking', async () => {
    const { hostUser, paidListingId } = await setup();
    const concurrencySessionId = await createSession(
      hostUser.client,
      paidListingId,
      { ...futureIsoRange(4, 7, 2), capacity: 2 },
    );
    const [guestB, guestC] = await Promise.all([newGuest('b'), newGuest('c')]);

    const [slipB, slipC] = await Promise.all([
      uploadTransferSlip(
        guestB.id,
        makeSlipBlob('image/png'),
        'race-b.png',
        guestB.client,
      ),
      uploadTransferSlip(
        guestC.id,
        makeSlipBlob('image/png'),
        'race-c.png',
        guestC.client,
      ),
    ]);
    expect(slipB.error).toBeNull();
    expect(slipC.error).toBeNull();
    uploadedSlipPaths.push(slipB.path!, slipC.path!);

    const notified = createInMemoryNotifier();
    const [resB, resC] = await Promise.all([
      createPaidBooking(
        {
          sessionId: concurrencySessionId,
          adults: 2,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '082-222-3333',
          transferSlipPath: slipB.path!,
        },
        {
          client: guestB.client,
          notifier: notified.notifier,
        },
      ),
      createPaidBooking(
        {
          sessionId: concurrencySessionId,
          adults: 2,
          youths: 0,
          guestName: 'Ploy Guest C',
          guestContact: '083-333-4444',
          transferSlipPath: slipC.path!,
        },
        {
          client: guestC.client,
          notifier: notified.notifier,
        },
      ),
    ]);

    const successes = [resB, resC].filter((r) => r.booking !== null);
    const failures = [resB, resC].filter((r) => r.booking === null);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    expect(failures[0].error).toMatch(
      /sold out|no longer open|not enough seats/i,
    );
    expect(notified.sent).toHaveLength(1);

    // Session must now be exactly full (2/2)
    const { data: sessionAfter } = await adminClient
      .from('sessions')
      .select('booked_seats, capacity, status')
      .eq('id', concurrencySessionId)
      .single();

    expect(sessionAfter?.booked_seats).toBe(2);
    expect(sessionAfter?.capacity).toBe(2);
    expect(sessionAfter?.status).toBe('full');
  });

  describe('rejections', () => {
    it('rejects an invalid MIME type before upload', async () => {
      await setup();
      const guestB = await newGuest('b');

      const badMime = await uploadTransferSlip(
        guestB.id,
        new Blob(['hello world'], { type: 'text/plain' }),
        'not-an-image.txt',
        guestB.client,
      );
      expect(badMime.path).toBeNull();
      expect(badMime.error).toMatch(/jpg, png, or webp/i);
    });

    it('rejects over-capacity requests', async () => {
      const { paidSessionId } = await setup();
      const [guestA, guestB] = await Promise.all([
        newGuest('a'),
        newGuest('b'),
      ]);
      // capacity 5, already 3 held -> requesting 3 fails
      await holdSeats(guestA, paidSessionId, { adults: 2, youths: 1 });
      const guestBUnattachedSlipPath = await uploadSlip(
        guestB,
        'unattached-slip.png',
      );

      const overCapRes = await createPaidBooking(
        {
          sessionId: paidSessionId,
          adults: 3,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '082-222-3333',
          transferSlipPath: guestBUnattachedSlipPath,
        },
        { client: guestB.client, notifier: null },
      );
      expect(overCapRes.booking).toBeNull();
      expect(overCapRes.error).toMatch(/not enough seats/i);
    });

    it('rejects a free (฿0) listing', async () => {
      const { freeSessionId } = await setup();
      const guestB = await newGuest('b');
      const guestBUnattachedSlipPath = await uploadSlip(
        guestB,
        'unattached-slip.png',
      );

      const freeRes = await createPaidBooking(
        {
          sessionId: freeSessionId,
          adults: 1,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '082-222-3333',
          transferSlipPath: guestBUnattachedSlipPath,
        },
        { client: guestB.client, notifier: null },
      );
      expect(freeRes.booking).toBeNull();
      expect(freeRes.error).toMatch(/free listings/i);
    });

    it('rejects a slip path from another Guest folder', async () => {
      const { paidSessionId } = await setup();
      const [guestA, guestB] = await Promise.all([
        newGuest('a'),
        newGuest('b'),
      ]);
      const { slipPath: guestASlipPath } = await holdSeats(
        guestA,
        paidSessionId,
        { adults: 2, youths: 1 },
      );

      const mismatchRes = await createPaidBooking(
        {
          sessionId: paidSessionId,
          adults: 1,
          youths: 0,
          guestName: 'Beam Guest B',
          guestContact: '082-222-3333',
          transferSlipPath: guestASlipPath,
        },
        { client: guestB.client, notifier: null },
      );
      expect(mismatchRes.booking).toBeNull();
      expect(mismatchRes.error).toMatch(/own private folder/i);
    });
  });
});
