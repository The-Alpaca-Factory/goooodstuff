import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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
  listingRow,
} from './helpers/fixtures';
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

const STUDIO_DEFAULTS = {
  name: 'Ari Handcraft Studio',
  bio: 'Tufting & ceramics in Soi Ari 4.',
  default_meeting_point: 'BTS Ari Exit 3, Soi Ari 4',
  default_meeting_note: 'Ring bell at the wooden gate.',
  default_google_maps_url: 'https://maps.app.goo.gl/arigoldenexample',
  default_promptpay_qr_url: 'https://example.com/studio-default-promptpay.png',
  default_promptpay_account_name: 'Ari Handcraft Co.',
  default_promptpay_id: '089-999-8888',
  host_contact: 'LINE: @arihandcraft / 089-999-8888',
};

const PAID_PACKAGE_LISTING = {
  title: 'Rug Tufting Package Workshop',
  tagline: 'Choose solo or Buddy Pack.',
  meeting_point: 'BTS Ari Exit 3',
  google_maps_url: 'https://maps.app.goo.gl/aritufting',
  highlights: ['All yarn included', 'Beginner friendly'],
  price: 900,
  youth_allowed: false,
  youth_price: 0,
  duration_hours: 3,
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
};

const FREE_PACKAGE_LISTING = {
  title: 'Free Community Sketch Jam',
  category: 'Social',
  price: 0,
  pricing_options: [
    { id: 'free-solo', name: 'Solo Spot', price: 0, seatsPerUnit: 1 },
    {
      id: 'free-buddy',
      name: 'Buddy Duo (2 seats)',
      price: 0,
      seatsPerUnit: 2,
    },
  ],
};

describe('T14 (#193): Studio Defaults, Package Options, Reschedule 48h & Booked-Guest Host Contact', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);

  let adminUser: TestUserContext;
  let hostUser: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let studioId = '';

  const studioIds: string[] = [];
  const uploadedSlipPaths: string[] = [];

  beforeEach(async () => {
    adminUser ??= await registry.createUser({
      label: 't14-admin',
      displayName: 'T14 Admin',
      isAdmin: true,
    });
    [hostUser, guestA, guestB] = await Promise.all([
      registry.createUser({
        label: 't14-host',
        displayName: 'Ari Studio Host',
      }),
      registry.createUser({
        label: 't14-guest-a',
        displayName: 'Mint Guest A',
      }),
      registry.createUser({
        label: 't14-guest-b',
        displayName: 'Beam Guest B',
      }),
    ]);
    studioId = await createStudio(hostUser, {
      approvedBy: adminUser,
      overrides: STUDIO_DEFAULTS,
    });
    studioIds.push(studioId);
  });

  afterAll(async () => {
    for (const id of studioIds) {
      await adminClient.from('bookings').delete().eq('studio_id', id);
    }
    if (uploadedSlipPaths.length > 0) {
      await adminClient.storage
        .from(TRANSFER_SLIPS_BUCKET)
        .remove(uploadedSlipPaths);
    }
    await registry.cleanupAll();
  });

  async function uploadSlip(guest: TestUserContext, name: string) {
    const res = await uploadTransferSlip(
      guest.id,
      makeSlipBlob(),
      name,
      guest.client,
    );
    expect(res.error).toBeNull();
    uploadedSlipPaths.push(res.path!);
    return res.path!;
  }

  async function paidPackageSession(capacity: number) {
    const listing = await createListing(hostUser.client, studioId, {
      ...PAID_PACKAGE_LISTING,
    });
    return createSession(hostUser.client, listing.id, {
      ...futureIsoRange(3, 0, 3),
      capacity,
    });
  }

  // Tampered price and seatsPerUnit from the client must be ignored by the server.
  async function bookPaidPackage(sessionId: string) {
    const slipPath = await uploadSlip(guestA, 't11-package-slip.png');
    const { data, error } = await guestA.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: 0,
      p_youths: 0,
      p_guest_name: 'Mint Guest A',
      p_guest_contact: '081-111-2222',
      p_transfer_slip_path: slipPath,
      p_guest_note: 'Buddy + Solo',
      p_selected_options: [
        { id: 'solo', quantity: 1, unitPrice: 1, seatsPerUnit: 1 },
        { id: 'buddy', quantity: 1, unitPrice: 1, seatsPerUnit: 1 },
      ],
    });
    expect(error).toBeNull();
    return data;
  }

  async function bookLegacyPaidAsGuestB() {
    const listing = await createListing(hostUser.client, studioId, {
      ...PAID_PACKAGE_LISTING,
      pricing_options: [],
    });
    const sessionId = await createSession(hostUser.client, listing.id, {
      ...futureIsoRange(4, 0, 3),
      capacity: 4,
    });
    const slipPath = await uploadSlip(guestB, 't11-reject-slip.png');
    return createPaidBooking(
      {
        sessionId,
        adults: 1,
        youths: 0,
        guestName: 'Beam Guest B',
        guestContact: '082-333-4444',
        transferSlipPath: slipPath,
      },
      { client: guestB.client, notifier: null },
    );
  }

  async function freePackageSession() {
    const listing = await createListing(hostUser.client, studioId, {
      ...FREE_PACKAGE_LISTING,
    });
    return createSession(hostUser.client, listing.id, {
      ...futureIsoRange(5, 0, 2),
      capacity: 5,
    });
  }

  async function bookFreePackageAsGuestA(sessionId: string) {
    return createFreeBooking(
      {
        sessionId,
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
  }

  async function bookReschedulePolicyAsGuestA() {
    const listing = await createListing(hostUser.client, studioId, {
      title: 'Wheel Throwing (48h Reschedule)',
      price: 1200,
      cancellation_policy: 'reschedule_48h',
      pricing_options: [],
    });
    const sessionId = await createSession(hostUser.client, listing.id, {
      ...futureIsoRange(6, 0, 2),
      capacity: 4,
    });
    const slipPath = await uploadSlip(guestA, 't11-resched-slip.png');
    return createPaidBooking(
      {
        sessionId,
        adults: 1,
        youths: 0,
        guestName: 'Mint Guest A',
        guestContact: '081-111-2222',
        transferSlipPath: slipPath,
      },
      { client: guestA.client, notifier: null },
    );
  }

  describe('Studio defaults and host_contact privacy', () => {
    it('exposes Studio defaults on an approved Studio to anon', async () => {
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
      });
    });

    it('revokes direct SELECT of host_contact (or *) from anon, other users and the owner', async () => {
      for (const client of [anonClient, guestA.client, hostUser.client]) {
        for (const col of ['host_contact', '*']) {
          const { error } = await client
            .from('studios')
            .select(col)
            .eq('id', studioId);
          expect(error?.code).toBe('42501');
        }
      }
    });

    it('lets the owner update host_contact and read it via get_studio_private_fields', async () => {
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
    });

    it('lets an admin read host_contact via get_studio_private_fields', async () => {
      const adminPrivate = await adminUser.client
        .rpc('get_studio_private_fields', { p_studio_ids: [studioId] })
        .maybeSingle<{ host_contact: string | null }>();
      expect(adminPrivate.error).toBeNull();
      expect(adminPrivate.data?.host_contact).toBe(
        STUDIO_DEFAULTS.host_contact,
      );
    });

    it('returns nothing from get_studio_private_fields for another Host', async () => {
      const otherHostUser = await registry.createUser({
        label: 't14-other-host',
        displayName: 'Other Studio Host',
      });
      const otherPrivate = await otherHostUser.client.rpc(
        'get_studio_private_fields',
        { p_studio_ids: [studioId] },
      );
      expect(otherPrivate.error).toBeNull();
      expect(otherPrivate.data).toEqual([]);
    });

    it('rejects an unsafe http:// default_google_maps_url', async () => {
      const { error: unsafeMapsErr } = await hostUser.client
        .from('studios')
        .update({ default_google_maps_url: 'http://maps.example.com/unsafe' })
        .eq('id', studioId);
      expect(unsafeMapsErr?.code).toBe('23514');
    });
  });

  describe('Listings that use Studio defaults and pricing options', () => {
    it.each([
      [
        'a negative price',
        [{ id: 'bad', name: 'Bad', price: -10, seatsPerUnit: 1 }],
      ],
      [
        'seatsPerUnit below 1',
        [{ id: 'bad', name: 'Bad', price: 500, seatsPerUnit: 0 }],
      ],
      [
        'a duplicate id',
        [
          { id: 'dup', name: 'One', price: 500, seatsPerUnit: 1 },
          { id: 'dup', name: 'Two', price: 900, seatsPerUnit: 2 },
        ],
      ],
    ])(
      'rejects invalid pricing_options with %s',
      async (_label, badOptions) => {
        const { error } = await hostUser.client.from('listings').insert(
          listingRow(studioId, {
            title: 'Invalid Package Listing',
            price: 500,
            pricing_options: badOptions,
            status: 'paused',
          }),
        );
        expect(error?.code).toBe('23514');
      },
    );

    it('saves a minimal paused draft without PromptPay QR or pricing_options', async () => {
      const { data: draft, error: draftErr } = await hostUser.client
        .from('listings')
        .insert(
          listingRow(studioId, {
            title: 'Minimal Draft Workshop',
            price: 900,
            status: 'paused',
            promptpay_qr_url: null,
          }),
        )
        .select('id, status')
        .single();
      expect(draftErr).toBeNull();
      expect(draft?.status).toBe('paused');
    });

    it('publishes a paid Listing without a per-Listing QR using the Studio default QR', async () => {
      const { data: paidListing, error: paidErr } = await hostUser.client
        .from('listings')
        .insert(listingRow(studioId, PAID_PACKAGE_LISTING))
        .select('id, status')
        .single();

      expect(paidErr).toBeNull();
      expect(paidListing?.status).toBe('published');
    });

    it('resolves the Studio default QR and package fields in the public reader', async () => {
      const listing = await createListing(hostUser.client, studioId, {
        ...PAID_PACKAGE_LISTING,
      });

      const { listing: mapped, error: mapErr } =
        await fetchPublishedListingBySlug(listing.slug, anonClient);
      expect(mapErr).toBeNull();
      expect(mapped?.googleMapsUrl).toBe('https://maps.app.goo.gl/aritufting');
      expect(mapped?.highlights).toEqual([
        'All yarn included',
        'Beginner friendly',
      ]);
      expect(mapped?.pricingOptions).toHaveLength(2);
      // The payment details are no longer public (#512); a signed-in Guest gets the Studio default
      expect(mapped?.promptPayQr).toBeUndefined();
      const { data: payment } = await guestA.client.rpc('get_payment_details', {
        p_listing_id: listing.id,
      });
      expect(payment?.qr_url).toBe(
        'https://example.com/studio-default-promptpay.png',
      );
    });
  });

  describe('paid package booking', () => {
    it('computes server-side package prices and multi-seat Buddy Pack holds in create_paid_booking', async () => {
      const paidBooking = await bookPaidPackage(await paidPackageSession(3));

      // 1*900 + 1*1600 = 2500 and 1*1 + 1*2 = 3 seats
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
    });

    it('marks the Session full when the package booking takes the last seats', async () => {
      const sessionId = await paidPackageSession(3);
      await bookPaidPackage(sessionId);

      const { data: paidSessAfter } = await adminClient
        .from('sessions')
        .select('booked_seats, status')
        .eq('id', sessionId)
        .single();
      expect(paidSessAfter).toEqual({ booked_seats: 3, status: 'full' });
    });

    it('lets the booked Guest read host_contact while the booking is pending_verification', async () => {
      const paidBooking = await bookPaidPackage(await paidPackageSession(3));

      const guestAContactPending = await fetchBookingHostContact(
        paidBooking.id,
        guestA.client,
      );
      expect(guestAContactPending).toEqual({
        hostContact: STUDIO_DEFAULTS.host_contact,
        error: null,
      });
    });

    it('hides host_contact from a Guest who did not book', async () => {
      const paidBooking = await bookPaidPackage(await paidPackageSession(3));

      const guestBContact = await fetchBookingHostContact(
        paidBooking.id,
        guestB.client,
      );
      expect(guestBContact).toEqual({ hostContact: null, error: null });
    });

    it('rejects get_booking_host_contact for anon', async () => {
      const paidBooking = await bookPaidPackage(await paidPackageSession(3));

      const anonContact = await anonClient.rpc('get_booking_host_contact', {
        p_booking_id: paidBooking.id,
      });
      expect(anonContact.error).not.toBeNull();
    });

    it('lets the owning Host read host_contact through get_booking_host_contact', async () => {
      const paidBooking = await bookPaidPackage(await paidPackageSession(3));

      const hostContactCheck = await fetchBookingHostContact(
        paidBooking.id,
        hostUser.client,
      );
      expect(hostContactCheck.hostContact).toBe(STUDIO_DEFAULTS.host_contact);
    });

    it('lets the booked Guest read the updated host_contact after the owner changes it', async () => {
      const paidBooking = await bookPaidPackage(await paidPackageSession(3));
      const updated = 'LINE OA: @arihandcraft_support';

      const { error } = await hostUser.client
        .from('studios')
        .update({ host_contact: updated })
        .eq('id', studioId);
      expect(error).toBeNull();

      const contact = await fetchBookingHostContact(
        paidBooking.id,
        guestA.client,
      );
      expect(contact).toEqual({ hostContact: updated, error: null });
    });

    it('keeps host_contact and maps selectedOptions after the Host approves the booking', async () => {
      const paidBooking = await bookPaidPackage(await paidPackageSession(3));

      const approveRes = await approveHostBooking(paidBooking.id, {
        client: hostUser.client,
        notifier: null,
      });
      expect(approveRes.error).toBeNull();

      const fetchedA = await fetchBookingById(paidBooking.id, guestA.client);
      expect(fetchedA.booking?.selectedOptions).toHaveLength(2);
      expect(fetchedA.booking?.totalPrice).toBe(2500);
    });

    it('prices a booking of a Listing without packages from the Listing price', async () => {
      const legacyPaidRes = await bookLegacyPaidAsGuestB();
      expect(legacyPaidRes.error).toBeNull();
      expect(legacyPaidRes.booking?.total).toBe(900);
      expect(legacyPaidRes.booking?.selected_options).toEqual([]);
    });

    it('hides host_contact from a Guest whose booking was rejected', async () => {
      const legacyPaidRes = await bookLegacyPaidAsGuestB();
      expect(legacyPaidRes.error).toBeNull();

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
    });
  });

  describe('free package booking', () => {
    it('confirms a free checkout with a multi-seat Buddy Pack and a Solo option', async () => {
      const freePkgRes = await bookFreePackageAsGuestA(
        await freePackageSession(),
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
    });

    it('holds three seats and keeps the Session open after a free package booking', async () => {
      const sessionId = await freePackageSession();
      await bookFreePackageAsGuestA(sessionId);

      const { data: freeSessAfter } = await adminClient
        .from('sessions')
        .select('booked_seats, status')
        .eq('id', sessionId)
        .single();
      expect(freeSessAfter).toEqual({ booked_seats: 3, status: 'open' });
    });

    it('rejects an unknown option id', async () => {
      const badOptionRes = await createFreeBooking(
        {
          sessionId: await freePackageSession(),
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
  });

  describe('reschedule_48h cancellation policy', () => {
    async function confirmedRescheduleBooking() {
      const bookingRes = await bookReschedulePolicyAsGuestA();
      expect(bookingRes.error).toBeNull();
      const bookingId = bookingRes.booking!.id;
      const approveRes = await approveHostBooking(bookingId, {
        client: hostUser.client,
        notifier: null,
      });
      expect(approveRes.error).toBeNull();
      return bookingId;
    }

    it('snapshots reschedule_48h on the booking', async () => {
      const bookingRes = await bookReschedulePolicyAsGuestA();
      expect(bookingRes.error).toBeNull();
      expect(bookingRes.booking?.cancellation_policy_snapshot).toBe(
        'reschedule_48h',
      );
    });

    it('rejects guest_cancel_booking with a clear 48-hour host-contact instruction', async () => {
      const bookingId = await confirmedRescheduleBooking();

      const cancelAttempt = await guestCancelBooking(bookingId, {
        client: guestA.client,
        notifier: null,
      });
      expect(cancelAttempt.booking).toBeNull();
      expect(cancelAttempt.error).toMatch(/48 hours?/i);
      expect(cancelAttempt.error).toMatch(/host/i);
    });

    it('keeps the booking confirmed after the rejected cancellation', async () => {
      const bookingId = await confirmedRescheduleBooking();
      await guestCancelBooking(bookingId, {
        client: guestA.client,
        notifier: null,
      });

      const { data: persisted } = await adminClient
        .from('bookings')
        .select('status')
        .eq('id', bookingId)
        .single();
      expect(persisted?.status).toBe('confirmed');
    });

    it('reports reschedule-only eligibility', () => {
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
});
