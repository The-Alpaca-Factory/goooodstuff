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
  createPaidBooking,
  fetchBookingById,
  fetchBookingHostContact,
  TRANSFER_SLIPS_BUCKET,
  uploadTransferSlip,
} from '../../src/services/bookingsService';
import {
  getGuestCancellationEligibility,
  guestCancelBooking,
} from '../../src/services/cancellationService';
import {
  approveHostBooking,
  rejectHostBooking,
} from '../../src/services/hostGuestsService';
import { fetchPublishedListingBySlug } from '../../src/services/listingsService';
import { STUDIO_PUBLIC_COLUMNS } from '../../src/lib/supabase';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeSlipBlob(): Blob {
  return new Blob([TINY_PNG_BYTES], { type: 'image/png' });
}

function futureIsoRange(daysAhead: number, durationHours = 2) {
  const start = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
  return {
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
  };
}

describe('T13 (#193): Studio Defaults, Package Options, Reschedule 48h & Booked-Guest Host Contact', () => {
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
  let paidPackageListingId = '';
  let paidPackageSlug = '';
  let freePackageListingId = '';
  let rescheduleListingId = '';

  let paidPackageSessionId = '';
  let paidSingleSessionId = '';
  let freePackageSessionId = '';
  let rescheduleSessionId = '';

  const uploadedSlipPaths: string[] = [];

  beforeAll(async () => {
    [hostUser, otherHostUser, guestA, guestB, adminUser] = await Promise.all([
      registry.createUser({
        label: 't13-host',
        displayName: 'Ari Studio Host',
      }),
      registry.createUser({
        label: 't13-other-host',
        displayName: 'Other Studio Host',
      }),
      registry.createUser({
        label: 't13-guest-a',
        displayName: 'Mint Guest A',
      }),
      registry.createUser({
        label: 't13-guest-b',
        displayName: 'Beam Guest B',
      }),
      registry.createUser({
        label: 't13-admin',
        displayName: 'T13 Admin',
        isAdmin: true,
      }),
    ]);

    const { data: studio, error: studioErr } = await hostUser.client
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: 'Ari Handcraft Studio',
        bio: 'Tufting & ceramics in Soi Ari 4.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        default_meeting_point: 'BTS Ari Exit 3, Soi Ari 4',
        default_meeting_note: 'Ring bell at the wooden gate.',
        default_google_maps_url: 'https://maps.app.goo.gl/arigoldenexample',
        default_promptpay_qr_url:
          'https://example.com/studio-default-promptpay.png',
        default_promptpay_account_name: 'Ari Handcraft Co.',
        default_promptpay_id: '089-999-8888',
        host_contact: 'LINE: @arihandcraft / 089-999-8888',
      })
      .select(STUDIO_PUBLIC_COLUMNS)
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
  });

  afterAll(async () => {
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

  it('keeps studios.host_contact private from anon/non-owners while exposing Studio defaults and owner private fields', async () => {
    // Public defaults are readable on approved studios
    const { data: publicStudio, error: publicErr } = await anonClient
      .from('studios')
      .select(STUDIO_PUBLIC_COLUMNS)
      .eq('id', studioId)
      .single();

    expect(publicErr).toBeNull();
    expect(publicStudio).toMatchObject({
      id: studioId,
      default_meeting_point: 'BTS Ari Exit 3, Soi Ari 4',
      default_meeting_note: 'Ring bell at the wooden gate.',
      default_google_maps_url: 'https://maps.app.goo.gl/arigoldenexample',
      default_promptpay_qr_url:
        'https://example.com/studio-default-promptpay.png',
      default_promptpay_account_name: 'Ari Handcraft Co.',
      default_promptpay_id: '089-999-8888',
    });

    // Direct SELECT of host_contact (or *) is revoked from anon, other users, and even authenticated owners
    for (const client of [anonClient, guestA.client, hostUser.client]) {
      for (const col of ['host_contact', '*']) {
        const { error } = await client
          .from('studios')
          .select(col)
          .eq('id', studioId);
        expect(error?.code).toBe('42501');
      }
    }

    // Owner can update host_contact and read it via get_studio_private_fields
    const { error: updateErr } = await hostUser.client
      .from('studios')
      .update({ host_contact: 'LINE OA: @arihandcraft_support' })
      .eq('id', studioId);
    expect(updateErr).toBeNull();

    const ownerPrivate = await hostUser.client
      .rpc('get_studio_private_fields', { p_studio_ids: [studioId] })
      .maybeSingle<{ host_contact: string | null }>();
    expect(ownerPrivate.error).toBeNull();
    expect(ownerPrivate.data?.host_contact).toBe(
      'LINE OA: @arihandcraft_support',
    );

    const adminPrivate = await adminUser.client
      .rpc('get_studio_private_fields', { p_studio_ids: [studioId] })
      .maybeSingle<{ host_contact: string | null }>();
    expect(adminPrivate.error).toBeNull();
    expect(adminPrivate.data?.host_contact).toBe(
      'LINE OA: @arihandcraft_support',
    );

    const otherPrivate = await otherHostUser.client.rpc(
      'get_studio_private_fields',
      { p_studio_ids: [studioId] },
    );
    expect(otherPrivate.error).toBeNull();
    expect(otherPrivate.data).toEqual([]);

    // Safe https:// scheme guard on default_google_maps_url
    const { error: unsafeMapsErr } = await hostUser.client
      .from('studios')
      .update({ default_google_maps_url: 'http://maps.example.com/unsafe' })
      .eq('id', studioId);
    expect(unsafeMapsErr?.code).toBe('23514');
  });

  it('publishes paid Listings using Studio default_promptpay_qr_url without a per-Listing QR override and validates pricing_options', async () => {
    paidPackageSlug = `t13-${runSuffix}-tufting-packages`;

    // Invalid pricing_options (negative price, seatsPerUnit < 1, duplicate id) are rejected
    const invalidCases = [
      [{ id: 'bad', name: 'Bad', price: -10, seatsPerUnit: 1 }],
      [{ id: 'bad', name: 'Bad', price: 500, seatsPerUnit: 0 }],
      [
        { id: 'dup', name: 'One', price: 500, seatsPerUnit: 1 },
        { id: 'dup', name: 'Two', price: 900, seatsPerUnit: 2 },
      ],
    ];
    for (const badOptions of invalidCases) {
      const { error } = await hostUser.client.from('listings').insert({
        studio_id: studioId,
        slug: `t13-${runSuffix}-bad-${crypto.randomBytes(2).toString('hex')}`,
        title: 'Invalid Package Listing',
        category: 'Craft',
        neighborhood: 'Ari',
        price: 500,
        pricing_options: badOptions,
        status: 'paused',
      });
      expect(error?.code).toBe('23514');
    }

    // Minimal paused draft succeeds without PromptPay QR or pricing_options
    const { data: draft, error: draftErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: `t13-${runSuffix}-minimal-draft`,
        title: 'Minimal Draft Workshop',
        category: 'Craft',
        neighborhood: 'Ari',
        price: 900,
        status: 'paused',
      })
      .select('id, status')
      .single();
    expect(draftErr).toBeNull();
    expect(draft?.status).toBe('paused');

    // Paid Listing published WITHOUT per-Listing promptpay_qr_url succeeds via Studio default_promptpay_qr_url
    const { data: paidListing, error: paidErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: paidPackageSlug,
        title: 'Rug Tufting Package Workshop',
        tagline: 'Choose solo or Buddy Pack.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'BTS Ari Exit 3',
        google_maps_url: 'https://maps.app.goo.gl/aritufting',
        highlights: ['All yarn included', 'Beginner friendly'],
        price: 900,
        youth_allowed: false,
        youth_price: 0,
        duration_hours: 3,
        max_group_size: 6,
        cancellation_policy: 'free_24h',
        pricing_options: [
          {
            id: 'solo',
            name: 'Solo Frame',
            price: 900,
            seatsPerUnit: 1,
            description: '1 frame for 1 guest',
          },
          {
            id: 'buddy',
            name: 'Buddy Pack (2 seats)',
            price: 1600,
            seatsPerUnit: 2,
            description: '2 frames for 2 guests',
          },
        ],
        schedule_config: {
          mode: 'recurring',
          daysOfWeek: [6, 0],
          times: ['14:00'],
          excludedDates: ['2026-12-31'],
        },
        promptpay_qr_url: null,
        status: 'published',
      })
      .select('id, status')
      .single();

    expect(paidErr).toBeNull();
    expect(paidListing?.status).toBe('published');
    paidPackageListingId = paidListing!.id;

    // Free Listing with free package options (including 2-seat Buddy Pack) + Reschedule 48h Listing
    const { data: extraListings, error: extraErr } = await hostUser.client
      .from('listings')
      .insert([
        {
          studio_id: studioId,
          slug: `t13-${runSuffix}-free-packages`,
          title: 'Free Community Sketch Jam',
          category: 'Social',
          neighborhood: 'Ari',
          price: 0,
          cancellation_policy: 'free_24h',
          pricing_options: [
            { id: 'free-solo', name: 'Solo Spot', price: 0, seatsPerUnit: 1 },
            {
              id: 'free-buddy',
              name: 'Buddy Duo (2 seats)',
              price: 0,
              seatsPerUnit: 2,
            },
          ],
          status: 'published',
        },
        {
          studio_id: studioId,
          slug: `t13-${runSuffix}-reschedule-48h`,
          title: 'Wheel Throwing (48h Reschedule)',
          category: 'Craft',
          neighborhood: 'Ari',
          price: 1200,
          cancellation_policy: 'reschedule_48h',
          pricing_options: [],
          status: 'published',
        },
      ])
      .select('id, slug, cancellation_policy');

    expect(extraErr).toBeNull();
    expect(extraListings).toHaveLength(2);
    freePackageListingId = extraListings!.find((l) =>
      l.slug.includes('free-packages'),
    )!.id;
    rescheduleListingId = extraListings!.find((l) =>
      l.slug.includes('reschedule-48h'),
    )!.id;

    // Create future sessions for each test flow
    const rPaidPkg = futureIsoRange(3, 3);
    const rPaidLegacy = futureIsoRange(4, 3);
    const rFreePkg = futureIsoRange(5, 2);
    const rResched = futureIsoRange(6, 2);

    const { data: sessions, error: sessErr } = await hostUser.client
      .from('sessions')
      .insert([
        {
          listing_id: paidPackageListingId,
          starts_at: rPaidPkg.starts_at,
          ends_at: rPaidPkg.ends_at,
          capacity: 3,
          status: 'open',
        },
        {
          listing_id: paidPackageListingId,
          starts_at: rPaidLegacy.starts_at,
          ends_at: rPaidLegacy.ends_at,
          capacity: 4,
          status: 'open',
        },
        {
          listing_id: freePackageListingId,
          starts_at: rFreePkg.starts_at,
          ends_at: rFreePkg.ends_at,
          capacity: 5,
          status: 'open',
        },
        {
          listing_id: rescheduleListingId,
          starts_at: rResched.starts_at,
          ends_at: rResched.ends_at,
          capacity: 4,
          status: 'open',
        },
      ])
      .select('id, listing_id');

    expect(sessErr).toBeNull();
    expect(sessions).toHaveLength(4);
    paidPackageSessionId = sessions![0].id;
    paidSingleSessionId = sessions![1].id;
    freePackageSessionId = sessions![2].id;
    rescheduleSessionId = sessions![3].id;

    // Public reader resolves Studio default PromptPay QR + IG-native fields
    const { listing: mapped, error: mapErr } =
      await fetchPublishedListingBySlug(paidPackageSlug, anonClient);
    expect(mapErr).toBeNull();
    expect(mapped?.googleMapsUrl).toBe('https://maps.app.goo.gl/aritufting');
    expect(mapped?.highlights).toEqual([
      'All yarn included',
      'Beginner friendly',
    ]);
    expect(mapped?.pricingOptions).toHaveLength(2);
    expect(mapped?.promptPayQr?.qrImageUrl).toBe(
      'https://example.com/studio-default-promptpay.png',
    );
  });

  it('computes server-side package prices & multi-seat Buddy Pack holds in create_paid_booking and create_free_booking, and grants booked-guest host_contact', async () => {
    // 1. Upload Transfer Slip for Guest A
    const uploadRes = await uploadTransferSlip(
      makeSlipBlob(),
      't13-package-slip.png',
      guestA.client,
    );
    expect(uploadRes.error).toBeNull();
    const slipPathA = uploadRes.path!;
    uploadedSlipPaths.push(slipPathA);

    // Tampered price/seatsPerUnit passed by client MUST be ignored; server computes 1*900 + 1*1600 = 2500 and 1*1 + 1*2 = 3 seats
    const { data: paidBooking, error: paidBookingErr } =
      await guestA.client.rpc('create_paid_booking', {
        p_session_id: paidPackageSessionId,
        p_adults: 0,
        p_youths: 0,
        p_guest_name: 'Mint Guest A',
        p_guest_contact: '081-111-2222',
        p_transfer_slip_path: slipPathA,
        p_guest_note: 'Buddy + Solo',
        p_selected_options: [
          { id: 'solo', quantity: 1, unitPrice: 1, seatsPerUnit: 1 },
          { id: 'buddy', quantity: 1, unitPrice: 1, seatsPerUnit: 1 },
        ],
      });

    expect(paidBookingErr).toBeNull();
    expect(paidBooking).toMatchObject({
      adults: 3,
      youths: 0,
      seat_count: 3,
      subtotal: 2500,
      total: 2500,
      status: 'pending_verification',
      selected_options: [
        {
          id: 'solo',
          name: 'Solo Frame',
          unitPrice: 900,
          seatsPerUnit: 1,
          quantity: 1,
        },
        {
          id: 'buddy',
          name: 'Buddy Pack (2 seats)',
          unitPrice: 1600,
          seatsPerUnit: 2,
          quantity: 1,
        },
      ],
    });

    // Session capacity was 3, so it is now 'full'
    const { data: paidSessAfter } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', paidPackageSessionId)
      .single();
    expect(paidSessAfter).toEqual({ booked_seats: 3, status: 'full' });

    // 2. Booked Guest A (even while pending_verification) can read host_contact; Guest B and anon cannot
    const guestAContactPending = await fetchBookingHostContact(
      paidBooking.id,
      guestA.client,
    );
    expect(guestAContactPending).toEqual({
      hostContact: 'LINE OA: @arihandcraft_support',
      error: null,
    });

    const guestBContact = await fetchBookingHostContact(
      paidBooking.id,
      guestB.client,
    );
    expect(guestBContact).toEqual({ hostContact: null, error: null });

    const anonContact = await anonClient.rpc('get_booking_host_contact', {
      p_booking_id: paidBooking.id,
    });
    expect(anonContact.error).not.toBeNull();

    // Owner and admin can also read via get_booking_host_contact
    const hostContactCheck = await fetchBookingHostContact(
      paidBooking.id,
      hostUser.client,
    );
    expect(hostContactCheck.hostContact).toBe('LINE OA: @arihandcraft_support');

    // Host approves Guest A's booking; Guest A still sees host_contact and LiveBooking maps selectedOptions
    const approveRes = await approveHostBooking(paidBooking.id, {
      client: hostUser.client,
      notifier: null,
    });
    expect(approveRes.error).toBeNull();

    const fetchedA = await fetchBookingById(paidBooking.id, guestA.client);
    expect(fetchedA.booking?.selectedOptions).toHaveLength(2);
    expect(fetchedA.booking?.totalPrice).toBe(2500);

    // 3. Rejected booking MUST NOT allow Guest B to read host_contact
    const slipUploadB = await uploadTransferSlip(
      makeSlipBlob(),
      't13-reject-slip.png',
      guestB.client,
    );
    uploadedSlipPaths.push(slipUploadB.path!);

    const legacyPaidRes = await createPaidBooking(
      {
        sessionId: paidSingleSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Beam Guest B',
        guestContact: '082-333-4444',
        transferSlipPath: slipUploadB.path!,
      },
      { client: guestB.client, notifier: null },
    );
    expect(legacyPaidRes.error).toBeNull();
    expect(legacyPaidRes.booking?.total).toBe(900);
    expect(legacyPaidRes.booking?.selected_options).toEqual([]);

    const rejectRes = await rejectHostBooking(
      legacyPaidRes.booking!.id,
      'Unclear transfer slip',
      { client: hostUser.client, notifier: null },
    );
    expect(rejectRes.error).toBeNull();

    const rejectedGuestContact = await fetchBookingHostContact(
      legacyPaidRes.booking!.id,
      guestB.client,
    );
    expect(rejectedGuestContact).toEqual({ hostContact: null, error: null });

    // 4. Free package checkout with multi-seat Buddy Pack (seatsPerUnit = 2) + Solo (seatsPerUnit = 1)
    const freePkgRes = await createFreeBooking(
      {
        sessionId: freePackageSessionId,
        adults: 0,
        youths: 0,
        guestName: 'Mint Guest A',
        guestContact: '081-111-2222',
        selectedOptions: [
          { id: 'free-solo', quantity: 1 },
          { id: 'free-buddy', quantity: 1 },
        ],
      },
      guestA.client,
    );
    expect(freePkgRes.error).toBeNull();
    expect(freePkgRes.booking).toMatchObject({
      adults: 3,
      youths: 0,
      seat_count: 3,
      subtotal: 0,
      total: 0,
      status: 'confirmed',
    });
    expect(freePkgRes.booking?.selected_options).toEqual([
      {
        id: 'free-solo',
        name: 'Solo Spot',
        unitPrice: 0,
        seatsPerUnit: 1,
        quantity: 1,
      },
      {
        id: 'free-buddy',
        name: 'Buddy Duo (2 seats)',
        unitPrice: 0,
        seatsPerUnit: 2,
        quantity: 1,
      },
    ]);

    const { data: freeSessAfter } = await adminClient
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', freePackageSessionId)
      .single();
    expect(freeSessAfter).toEqual({ booked_seats: 3, status: 'open' });

    // Unknown option id is rejected
    const badOptionRes = await createFreeBooking(
      {
        sessionId: freePackageSessionId,
        adults: 0,
        youths: 0,
        guestName: 'Beam Guest B',
        guestContact: '082-333-4444',
        selectedOptions: [{ id: 'nonexistent', quantity: 1 }],
      },
      guestB.client,
    );
    expect(badOptionRes.booking).toBeNull();
    expect(badOptionRes.error).toMatch(/invalid pricing option/i);
  });

  it('rejects guest_cancel_booking for reschedule_48h with a clear 48-hour host-contact instruction', async () => {
    const slipUpload = await uploadTransferSlip(
      makeSlipBlob(),
      't13-resched-slip.png',
      guestA.client,
    );
    uploadedSlipPaths.push(slipUpload.path!);

    const bookingRes = await createPaidBooking(
      {
        sessionId: rescheduleSessionId,
        adults: 1,
        youths: 0,
        guestName: 'Mint Guest A',
        guestContact: '081-111-2222',
        transferSlipPath: slipUpload.path!,
      },
      { client: guestA.client, notifier: null },
    );
    expect(bookingRes.error).toBeNull();
    const bookingId = bookingRes.booking!.id;
    expect(bookingRes.booking?.cancellation_policy_snapshot).toBe(
      'reschedule_48h',
    );

    const approveRes = await approveHostBooking(bookingId, {
      client: hostUser.client,
      notifier: null,
    });
    expect(approveRes.error).toBeNull();

    const cancelAttempt = await guestCancelBooking(bookingId, {
      client: guestA.client,
      notifier: null,
    });
    expect(cancelAttempt.booking).toBeNull();
    expect(cancelAttempt.error).toMatch(/48 hours?/i);
    expect(cancelAttempt.error).toMatch(/host/i);

    // Booking remains confirmed and seats remain held
    const { data: persisted } = await adminClient
      .from('bookings')
      .select('status')
      .eq('id', bookingId)
      .single();
    expect(persisted?.status).toBe('confirmed');

    expect(
      getGuestCancellationEligibility({
        dbStatus: 'confirmed',
        cancellationPolicySnapshot: 'reschedule_48h',
        startsAt: futureIsoRange(6).starts_at,
      }),
    ).toEqual({
      canCancel: false,
      reasonLabel: 'Reschedule only (48h+ notice to host)',
    });
  });
});
