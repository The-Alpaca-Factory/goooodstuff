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

// Minimal valid 1x1 PNG binary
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

describe('T6 (#44): Paid Listing PromptPay Checkout, Private Transfer Slip RLS & Atomic Seat Hold', () => {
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
  let paidListingId = '';
  let freeListingId = '';

  let paidSessionId = '';
  let concurrencySessionId = '';
  let freeSessionId = '';

  let guestASlipPath = '';
  let guestBUnattachedSlipPath = '';

  const uploadedSlipPaths: string[] = [];
  const createdBookingIds: string[] = [];

  beforeAll(async () => {
    hostUser = await registry.createUser({
      label: 't6-host',
      displayName: 'Thonglor Clay Studio Host',
    });
    guestA = await registry.createUser({
      label: 't6-guest-a',
      displayName: 'Mint Guest A',
    });
    guestB = await registry.createUser({
      label: 't6-guest-b',
      displayName: 'Beam Guest B',
    });
    guestC = await registry.createUser({
      label: 't6-guest-c',
      displayName: 'Ploy Guest C',
    });
    adminUser = await registry.createUser({
      label: 't6-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });

    // Host creates Studio and Admin approves it
    const { data: studio, error: studioErr } = await hostUser.client
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: 'Thonglor Clay & Glaze Studio',
        bio: 'Small-batch wheel-throwing and handbuilding sessions.',
        primary_neighborhood: 'Thonglor',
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

    if (approveErr) {
      throw new Error(`Approve studio failed: ${approveErr.message}`);
    }

    // 1. Published Paid Listing (฿850 adult, ฿450 youth, non_refundable, Static PromptPay QR)
    const { data: paidListing, error: paidListingErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: `t6-${runSuffix}-wheel-ceramics`,
        title: 'Wheel-Thrown Matcha Bowl Workshop',
        tagline: 'Hands-on ceramics with kiln firing included.',
        category: 'Craft',
        neighborhood: 'Thonglor',
        meeting_point: 'Thonglor Soi 13 Courtyard',
        price: 850,
        youth_allowed: true,
        youth_price: 450,
        duration_hours: 2,
        max_group_size: 6,
        cancellation_policy: 'non_refundable',
        promptpay_qr_url: 'https://example.com/thonglor-static-promptpay.png',
        promptpay_account_name: 'Thonglor Clay Studio Co.',
        promptpay_id: '081-234-5678',
        status: 'published',
      })
      .select('id')
      .single();

    if (paidListingErr || !paidListing) {
      throw new Error(`Setup paid listing failed: ${paidListingErr?.message}`);
    }
    paidListingId = paidListing.id;

    // 2. Published Free Listing (฿0) to verify create_paid_booking rejects free listings
    const { data: freeListing, error: freeListingErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: `t6-${runSuffix}-free-open-studio`,
        title: 'Sunday Open Kiln Visit',
        tagline: 'Free studio walk-through and tea.',
        category: 'Social',
        neighborhood: 'Thonglor',
        meeting_point: 'Thonglor Soi 13 Courtyard',
        price: 0,
        duration_hours: 1,
        max_group_size: 10,
        cancellation_policy: 'free_24h',
        status: 'published',
      })
      .select('id')
      .single();

    if (freeListingErr || !freeListing) {
      throw new Error(`Setup free listing failed: ${freeListingErr?.message}`);
    }
    freeListingId = freeListing.id;

    // Sessions: 1 main paid session (cap 5), 1 concurrency session (cap 2), 1 free session (cap 5)
    const t1 = futureIsoRange(3, 7, 2);
    const t2 = futureIsoRange(4, 7, 2);
    const t3 = futureIsoRange(5, 7, 1);

    const { data: sessions, error: sessionsErr } = await hostUser.client
      .from('sessions')
      .insert([
        {
          listing_id: paidListingId,
          starts_at: t1.starts_at,
          ends_at: t1.ends_at,
          capacity: 5,
          status: 'open',
        },
        {
          listing_id: paidListingId,
          starts_at: t2.starts_at,
          ends_at: t2.ends_at,
          capacity: 2,
          status: 'open',
        },
        {
          listing_id: freeListingId,
          starts_at: t3.starts_at,
          ends_at: t3.ends_at,
          capacity: 5,
          status: 'open',
        },
      ])
      .select('id, listing_id, capacity');

    if (sessionsErr || !sessions || sessions.length !== 3) {
      throw new Error(`Setup sessions failed: ${sessionsErr?.message}`);
    }

    const paidSessions = sessions.filter((s) => s.listing_id === paidListingId);
    paidSessionId = paidSessions.find((s) => s.capacity === 5)!.id;
    concurrencySessionId = paidSessions.find((s) => s.capacity === 2)!.id;
    freeSessionId = sessions.find((s) => s.listing_id === freeListingId)!.id;
  });

  afterAll(async () => {
    // 1. Delete bookings first because bookings.session_id uses ON DELETE RESTRICT
    if (createdBookingIds.length > 0) {
      await adminClient.from('bookings').delete().in('id', createdBookingIds);
    }
    if (studioId) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }

    // 2. Remove all uploaded transfer slip objects from private storage
    if (uploadedSlipPaths.length > 0) {
      await adminClient.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .remove(uploadedSlipPaths);
    }

    // 3. Delete test users (cascades profiles, studios, listings, sessions)
    await registry.cleanupAll();
  });

  it('uploads Transfer Slip to private bucket, creates Pending Verification Booking with immediate Seat Hold, server-computed THB snapshot, and dispatches mocked Host email', async () => {
    const upload = await uploadTransferSlip(
      makeSlipBlob('image/png'),
      'kplus-slip.png',
      guestA.client,
    );
    expect(upload.error).toBeNull();
    expect(upload.path).toBeTruthy();
    expect(upload.path!.startsWith(`${guestA.id}/`)).toBe(true);
    guestASlipPath = upload.path!;
    uploadedSlipPaths.push(guestASlipPath);

    const mockEmail = createMockEmailTransport();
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
        emailTransport: mockEmail.transport,
        notificationContext: {
          hostEmail: hostUser.email,
          listingTitle: 'Wheel-Thrown Matcha Bowl Workshop',
        },
      },
    );

    expect(res.error).toBeNull();
    expect(res.booking).toBeTruthy();
    expect(res.notificationDispatched).toBe(true);
    expect(res.notificationError).toBeNull();

    const booking = res.booking!;
    createdBookingIds.push(booking.id);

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

    // Host email dispatched via mocked emailTransport
    expect(mockEmail.sentMessages).toHaveLength(1);
    const sent = mockEmail.sentMessages[0];
    expect(sent.to).toBe(hostUser.email);
    expect(sent.subject).toContain('Wheel-Thrown Matcha Bowl Workshop');
    expect(sent.text).toContain('Mint Guest A');
    expect(sent.text).toContain('฿2,150');
    expect(sent.text).toContain(booking.ticket_code);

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
    const secondSlip = await uploadTransferSlip(
      makeSlipBlob('image/png'),
      'second-slip.png',
      guestA.client,
    );
    expect(secondSlip.error).toBeNull();
    uploadedSlipPaths.push(secondSlip.path!);

    const mockEmail = createMockEmailTransport();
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
        emailTransport: mockEmail.transport,
        notificationContext: {
          hostEmail: hostUser.email,
          listingTitle: 'Wheel-Thrown Matcha Bowl Workshop',
        },
      },
    );

    expect(dupRes.booking).toBeNull();
    expect(dupRes.error).toMatch(/awaiting host verification/i);
    expect(mockEmail.sentMessages).toHaveLength(0);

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

  it('isolates private transfer-slips via Storage RLS: blocks anon & other Guests, allows owning Guest, owning Studio Host, and Admin', async () => {
    // 1. Anon cannot download or sign Guest A's slip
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

    // 2. Guest B cannot download or sign Guest A's slip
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

    // 3. Guest B cannot upload into Guest A's private folder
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

    // 4. Guest A CAN sign & download their own slip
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

    // 5. Owning Studio Host CAN sign & download Guest A's slip (linked via bookings.transfer_slip_path)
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

    // 6. Owning Studio Host CANNOT read an unrelated slip from Guest B not attached to any Booking
    const guestBSlip = await uploadTransferSlip(
      makeSlipBlob('image/png'),
      'unattached-slip.png',
      guestB.client,
    );
    expect(guestBSlip.error).toBeNull();
    guestBUnattachedSlipPath = guestBSlip.path!;
    uploadedSlipPaths.push(guestBUnattachedSlipPath);

    const hostReadUnattached = await hostUser.client.storage
      .from(TRANSFER_SLIPS_BUCKET)
      .download(guestBUnattachedSlipPath);
    expect(hostReadUnattached.error).toBeTruthy();
    expect(hostReadUnattached.data).toBeNull();

    // 7. Admin CAN read any transfer slip
    const adminDownload = await adminUser.client.storage
      .from(TRANSFER_SLIPS_BUCKET)
      .download(guestASlipPath);
    expect(adminDownload.error).toBeNull();
    expect(adminDownload.data).toBeTruthy();
  });

  it('serializes concurrent Seat Hold submissions via SELECT ... FOR UPDATE without overbooking', async () => {
    const [slipB, slipC] = await Promise.all([
      uploadTransferSlip(
        makeSlipBlob('image/png'),
        'race-b.png',
        guestB.client,
      ),
      uploadTransferSlip(
        makeSlipBlob('image/png'),
        'race-c.png',
        guestC.client,
      ),
    ]);
    expect(slipB.error).toBeNull();
    expect(slipC.error).toBeNull();
    uploadedSlipPaths.push(slipB.path!, slipC.path!);

    const mockEmail = createMockEmailTransport();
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
          emailTransport: mockEmail.transport,
          notificationContext: {
            hostEmail: hostUser.email,
            listingTitle: 'Wheel-Thrown Matcha Bowl Workshop',
          },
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
          emailTransport: mockEmail.transport,
          notificationContext: {
            hostEmail: hostUser.email,
            listingTitle: 'Wheel-Thrown Matcha Bowl Workshop',
          },
        },
      ),
    ]);

    const successes = [resB, resC].filter((r) => r.booking !== null);
    const failures = [resB, resC].filter((r) => r.booking === null);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    createdBookingIds.push(successes[0].booking!.id);

    expect(failures[0].error).toMatch(
      /sold out|no longer open|not enough seats/i,
    );
    expect(mockEmail.sentMessages).toHaveLength(1);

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

  it('rejects over-capacity requests, free (฿0) listings, mismatched slip paths, and invalid MIME types', async () => {
    // 1. Invalid MIME type blocked before upload
    const badMime = await uploadTransferSlip(
      new Blob(['hello world'], { type: 'text/plain' }),
      'not-an-image.txt',
      guestB.client,
    );
    expect(badMime.path).toBeNull();
    expect(badMime.error).toMatch(/jpg, png, or webp/i);

    // 2. Over-capacity on paidSessionId (capacity 5, already 3 held -> requesting 3 fails)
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

    // 3. Free listing (price = 0) rejected by create_paid_booking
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

    // 4. Mismatched slip path (Guest B passing Guest A's folder path) rejected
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
