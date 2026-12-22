import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fetchMyListingBySlug,
  updateListingWithSessions,
} from '../../src/services/hostListingsService';
import {
  buildWizardFormValuesFromListing,
  buildWizardSubmissionInput,
  validatePublishListing,
} from '../../src/utils/listingForm';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  uniqueSuffix,
} from './helpers/fixtures';

const HOUR_MS = 3_600_000;

describe('T25 (#637): saving a Published Listing with only past Sessions', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let guest: TestUserContext;
  let studioId = '';

  beforeAll(async () => {
    const adminUser = await registry.createUser({
      label: 't25-admin',
      isAdmin: true,
    });
    host = await registry.createUser({ label: 't25-host' });
    guest = await registry.createUser({ label: 't25-guest' });
    studioId = await createStudio(host, { approvedBy: adminUser });
  });

  afterAll(async () => {
    await admin.from('bookings').delete().eq('studio_id', studioId);
    await registry.cleanupAll();
  });

  // A whole minute, as the form keeps only HH:mm
  const range = (daysFromNow: number) => {
    const start = new Date(Date.now() + daysFromNow * 24 * HOUR_MS);
    start.setUTCMinutes(0, 0, 0);
    return {
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 2 * HOUR_MS).toISOString(),
    };
  };

  async function sessionsOf(listingId: string) {
    const { data, error } = await admin
      .from('sessions')
      .select('*')
      .eq('listing_id', listingId)
      .order('starts_at');
    if (error) throw new Error(error.message);
    return data;
  }

  it('saves a new QR and description and leaves the Sessions and Booking unchanged', async () => {
    const listing = await createListing(host.client, studioId, {
      price: 500,
      max_group_size: 6,
      google_maps_url: 'https://maps.app.goo.gl/t25',
      categories: ['Craft'],
      images: [{ url: 'https://example.com/cover.png', alt: 'Cover' }],
      about: { intro: 'Old.', steps: [], included: [], goodToKnow: [] },
      promptpay_qr_url: 'https://example.com/old-qr.png',
      promptpay_id: '0812345678',
    });

    // Booked while upcoming, then moved into the past
    const booked = await createSession(host.client, listing.id, {
      ...range(3),
      capacity: 6,
    });
    const { data: booking, error: bookingError } = await guest.client.rpc(
      'create_paid_booking',
      {
        p_session_id: booked,
        p_adults: 4,
        p_youths: 0,
        p_guest_name: 'Guest',
        p_guest_contact: '081-000-0000',
        p_transfer_slip_path: `${guest.id}/slip-${uniqueSuffix()}.jpg`,
      },
    );
    expect(bookingError).toBeNull();
    const moved = await admin
      .from('sessions')
      .update(range(-3))
      .eq('id', booked);
    expect(moved.error).toBeNull();
    await createSession(host.client, listing.id, {
      ...range(-2),
      capacity: 5,
    });

    const sessionsBefore = await sessionsOf(listing.id);
    const readBooking = () =>
      admin.from('bookings').select('*').eq('id', booking!.id).single();
    const bookingBefore = (await readBooking()).data;

    const read = await fetchMyListingBySlug(listing.slug, {
      client: host.client,
    });
    expect(read.error).toBeNull();
    const values = {
      ...buildWizardFormValuesFromListing(read.listing!, read.studio),
      description: 'New description.',
      promptPayQr: {
        qrImageUrl: 'https://example.com/new-qr.png',
        promptPayId: '0898765432',
      },
      // Both differ from the past Sessions, one below the booked Seats
      durationHours: 1,
      maxGroupSize: 3,
    };
    expect(
      validatePublishListing(values, {
        studioVerificationStatus: 'approved',
        savedListing: read.listing!,
      }),
    ).toEqual({});

    const saved = await updateListingWithSessions(
      read.listing!.id!,
      buildWizardSubmissionInput(values, 'published', read.studio),
      { client: host.client },
    );
    expect(saved.error).toBeNull();
    expect(saved.listing?.about.intro).toBe('New description.');
    expect(saved.listing?.promptPayQr?.qrImageUrl).toBe(
      'https://example.com/new-qr.png',
    );
    expect(saved.listing?.maxGroupSize).toBe(3);
    expect(await sessionsOf(listing.id)).toEqual(sessionsBefore);
    expect((await readBooking()).data).toEqual(bookingBefore);
  });

  it.each([
    ['a past Session', true],
    ['no Session', false],
  ])(
    'refuses a stale form opened with %s once another tab added a date',
    async (_, withPast) => {
      const listing = await createListing(host.client, studioId, {
        google_maps_url: 'https://maps.app.goo.gl/t25',
        categories: ['Craft'],
        images: [{ url: 'https://example.com/cover.png', alt: 'Cover' }],
        about: { intro: 'Old.', steps: [], included: [], goodToKnow: [] },
      });
      if (withPast) {
        await createSession(host.client, listing.id, {
          ...range(-3),
          capacity: 5,
        });
      }
      const read = await fetchMyListingBySlug(listing.slug, {
        client: host.client,
      });
      await createSession(host.client, listing.id, range(4));
      const sessionsBefore = await sessionsOf(listing.id);

      const saved = await updateListingWithSessions(
        read.listing!.id!,
        buildWizardSubmissionInput(
          {
            ...buildWizardFormValuesFromListing(read.listing!, read.studio),
            description: 'New description.',
          },
          'published',
          read.studio,
        ),
        { client: host.client },
      );
      expect(saved.error).toMatch(/changed elsewhere/);
      expect(await sessionsOf(listing.id)).toEqual(sessionsBefore);
      const { data } = await admin
        .from('listings')
        .select('about')
        .eq('id', listing.id)
        .single();
      expect(data?.about).toMatchObject({ intro: 'Old.' });
    },
  );
});
