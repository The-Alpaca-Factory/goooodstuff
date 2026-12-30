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
import { extractBangkokDateAndTime } from '../../shared/data/listings';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  storeSlip,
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
      images: [
        { url: 'https://example.com/cover.png', alt: 'Cover' },
        { url: 'https://example.com/photo-2.png', alt: 'Photo 2' },
        { url: 'https://example.com/photo-3.png', alt: 'Photo 3' },
      ],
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
        p_transfer_slip_path: await storeSlip(guest),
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
      {
        ownerId: host.id,
        ...buildWizardSubmissionInput(values, 'published', read.studio),
      },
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

  // What the form page sends: its values and the Sessions it showed
  const open = async (slug: string) => {
    const read = await fetchMyListingBySlug(slug, { client: host.client });
    const listing = read.listing!;
    const values = buildWizardFormValuesFromListing(listing, read.studio);
    const save = (over: Partial<typeof values> = {}) => {
      const next = { ...values, ...over };
      expect(
        validatePublishListing(next, {
          studioVerificationStatus: 'approved',
          savedListing: listing,
        }),
      ).toEqual({});
      return updateListingWithSessions(
        listing.id!,
        {
          ownerId: host.id,
          ...buildWizardSubmissionInput(next, 'published', read.studio),
          loadedSessions: listing.sessions!.map(({ id, startsAt }) => ({
            id,
            startsAt,
          })),
        },
        { client: host.client },
      );
    };
    return { listing, values, save };
  };

  const freeListing = () =>
    createListing(host.client, studioId, {
      google_maps_url: 'https://maps.app.goo.gl/t25',
      categories: ['Craft'],
      images: [
        { url: 'https://example.com/cover.png', alt: 'Cover' },
        { url: 'https://example.com/photo-2.png', alt: 'Photo 2' },
        { url: 'https://example.com/photo-3.png', alt: 'Photo 3' },
      ],
      about: { intro: 'Old.', steps: [], included: [], goodToKnow: [] },
      max_group_size: 6,
    });

  const dayKey = (daysFromNow: number) =>
    extractBangkokDateAndTime(range(daysFromNow).starts_at);

  // Booked while upcoming, then moved into the past
  async function pastBooked(listingId: string) {
    const id = await createSession(host.client, listingId, {
      ...range(3),
      capacity: 6,
    });
    const { data, error } = await guest.client.rpc('create_free_booking', {
      p_session_id: id,
      p_adults: 4,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '081-000-0000',
    });
    expect(error).toBeNull();
    const moved = await admin.from('sessions').update(range(-3)).eq('id', id);
    expect(moved.error).toBeNull();
    const booking = () =>
      admin.from('bookings').select('*').eq('id', data!.id).single();
    return { id, booking };
  }

  it('lowers the group size with an upcoming Session, then saves a title (#646)', async () => {
    const listing = await freeListing();
    const past = await pastBooked(listing.id);
    const upcoming = await createSession(host.client, listing.id, {
      ...range(4),
      capacity: 6,
    });
    const find = async (id: string) =>
      (await sessionsOf(listing.id)).find((s) => s.id === id)!;
    const pastBefore = await find(past.id);
    const bookingBefore = (await past.booking()).data;

    const lowered = await (await open(listing.slug)).save({ maxGroupSize: 3 });
    expect(lowered.error).toBeNull();
    expect((await find(upcoming)).capacity).toBe(3);

    const titled = await (
      await open(listing.slug)
    ).save({ title: 'New title' });
    expect(titled.error).toBeNull();
    expect(titled.listing?.title).toBe('New title');
    expect(await find(past.id)).toEqual(pastBefore);
    expect((await past.booking()).data).toEqual(bookingBefore);
  });

  it('adds a date below past booked Seats, then saves a title (#646)', async () => {
    const listing = await freeListing();
    const past = await pastBooked(listing.id);
    const before = await sessionsOf(listing.id);
    const { dateIso, time } = dayKey(5);

    const first = await open(listing.slug);
    const added = await first.save({
      maxGroupSize: 3,
      sessionTimes: { ...first.values.sessionTimes, [dateIso]: [time] },
    });
    expect(added.error).toBeNull();

    const titled = await (
      await open(listing.slug)
    ).save({ title: 'New title' });
    expect(titled.error).toBeNull();
    const after = await sessionsOf(listing.id);
    expect(after).toHaveLength(2);
    expect(after.find((s) => s.id === past.id)).toEqual(before[0]);
  });

  it.each([
    ['a past Session', true],
    ['no Session', false],
  ])(
    'keeps both dates when two forms opened with %s each add one',
    async (_, withPast) => {
      const listing = await freeListing();
      if (withPast) {
        await createSession(host.client, listing.id, {
          ...range(-3),
          capacity: 5,
        });
      }
      const [tabA, tabB] = [await open(listing.slug), await open(listing.slug)];
      const [dateB, dateA] = [dayKey(4), dayKey(5)];
      const add = (form: typeof tabA, key: typeof dateA) => ({
        sessionTimes: {
          ...form.values.sessionTimes,
          [key.dateIso]: [key.time],
        },
      });

      expect((await tabB.save(add(tabB, dateB))).error).toBeNull();
      const bSession = (await sessionsOf(listing.id)).at(-1)!;
      const saved = await tabA.save(add(tabA, dateA));
      expect(saved.error).toBeNull();

      const after = await sessionsOf(listing.id);
      expect(after).toHaveLength(withPast ? 3 : 2);
      expect(after.find((s) => s.id === bSession.id)).toEqual(bSession);
      expect(saved.listing?.sessions).toHaveLength(after.length);
    },
  );
});
