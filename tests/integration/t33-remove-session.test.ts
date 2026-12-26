import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fetchMyListingBySlug,
  updateListingWithSessions,
} from '../../src/services/hostListingsService';
import {
  buildWizardFormValuesFromListing,
  buildWizardSubmissionInput,
} from '../../src/utils/listingForm';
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
  storeSlip,
} from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';

const ENDED = [
  'cancelled',
  'cancelled_refund_pending',
  'refunded',
  'rejected',
] as const;
const LIVE = ['pending_verification', 'confirmed', 'checked_in'] as const;

describe('T33 (#658): a Host removes a Session', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let otherHost: TestUserContext;
  let studioId = '';
  let otherStudioId = '';

  beforeAll(async () => {
    host = await registry.createUser({ label: 't33-host' });
    otherHost = await registry.createUser({ label: 't33-other' });
    studioId = await createStudio(host);
    otherStudioId = await createStudio(otherHost);
  });

  afterAll(async () => {
    await admin
      .from('bookings')
      .delete()
      .in('studio_id', [studioId, otherStudioId]);
    await registry.cleanupAll();
  });

  const freeListing = () =>
    createListing(host.client, studioId, {
      google_maps_url: 'https://maps.app.goo.gl/t33',
      categories: ['Craft'],
      images: [{ url: 'https://example.com/cover.png', alt: 'Cover' }],
      about: { intro: 'Old.', steps: [], included: [], goodToKnow: [] },
    });

  const remove = (sessionId: string, client = host.client) =>
    client.rpc('host_remove_session', { p_session_id: sessionId });

  const sessionRow = async (id: string) =>
    (await admin.from('sessions').select('*').eq('id', id).maybeSingle()).data;
  const bookingRow = async (id: string) =>
    (await admin.from('bookings').select('*').eq('id', id).single()).data!;
  const notificationsFor = async (bookingId: string) =>
    (
      await admin
        .from('notifications')
        .select('*')
        .eq('booking_id', bookingId)
        .order('id')
    ).data!;

  // A new Guest each time, because one User can make only a few Bookings in a short time
  async function book(sessionId: string) {
    const guest = await registry.createUser({ label: 't33-guest' });
    const result = await guest.client.rpc('create_free_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '081-000-0000',
    });
    return { ...result, guest };
  }

  // Sets the status and Seats directly, so each status is covered
  async function bookingIn(status: string) {
    const listing = await freeListing();
    const sessionId = await createSession(host.client, listing.id);
    const booked = await book(sessionId);
    expect(booked.error).toBeNull();
    const bookingId = booked.data!.id as string;
    const set = await admin
      .from('bookings')
      .update({ status })
      .eq('id', bookingId);
    expect(set.error).toBeNull();
    if (!(LIVE as readonly string[]).includes(status)) {
      const released = await admin
        .from('sessions')
        .update({ booked_seats: 0 })
        .eq('id', sessionId);
      expect(released.error).toBeNull();
    }
    return { listing, sessionId, bookingId, guest: booked.guest };
  }

  it('deletes a Session with no Booking, also when called again', async () => {
    const listing = await freeListing();
    const sessionId = await createSession(host.client, listing.id);
    expect(await remove(sessionId)).toMatchObject({
      data: 'deleted',
      error: null,
    });
    expect(await sessionRow(sessionId)).toBeNull();
    expect(await remove(sessionId)).toMatchObject({
      data: 'deleted',
      error: null,
    });
  });

  it.each(ENDED)(
    'marks a Session with a %s Booking Cancelled and changes nothing else',
    async (status) => {
      const s = await bookingIn(status);
      const booking = await bookingRow(s.bookingId);
      const notifications = await notificationsFor(s.bookingId);

      for (let call = 0; call < 2; call++) {
        expect(await remove(s.sessionId)).toMatchObject({
          data: 'cancelled',
          error: null,
        });
      }

      expect(await sessionRow(s.sessionId)).toMatchObject({
        status: 'cancelled',
        cancel_reason: null,
        booked_seats: 0,
      });
      expect(await bookingRow(s.bookingId)).toEqual(booking);
      expect(await notificationsFor(s.bookingId)).toEqual(notifications);

      // Gone from Discover, still readable by the Guest who booked it
      const anon = await createAnonClient()
        .from('sessions')
        .select('id')
        .eq('id', s.sessionId);
      expect(anon.data).toEqual([]);
      const own = await s.guest.client
        .from('bookings')
        .select('status, session:sessions(id)')
        .eq('id', s.bookingId)
        .single();
      expect(own.data).toEqual({ status, session: { id: s.sessionId } });
      expect((await book(s.sessionId)).error?.message).toMatch(
        /no longer open/,
      );
    },
  );

  it.each(LIVE)('refuses a Session with a %s Booking', async (status) => {
    const s = await bookingIn(status);
    const before = await sessionRow(s.sessionId);
    const { error } = await remove(s.sessionId);
    expect(error?.message).toBe('Cannot remove a Session with a live Booking');
    expect(await sessionRow(s.sessionId)).toEqual(before);
    expect((await bookingRow(s.bookingId)).status).toBe(status);
  });

  // The Seats and the Booking are each enough on their own
  it('refuses a Session with booked Seats or a live Booking alone', async () => {
    const listing = await freeListing();
    const seats = await createSession(host.client, listing.id);
    await admin.from('sessions').update({ booked_seats: 2 }).eq('id', seats);
    expect((await remove(seats)).error?.message).toMatch(/live Booking/);

    const s = await bookingIn('confirmed');
    await admin
      .from('sessions')
      .update({ booked_seats: 0 })
      .eq('id', s.sessionId);
    expect((await remove(s.sessionId)).error?.message).toMatch(/live Booking/);
  });

  it('refuses a Session that a Guest books while the Host removes it', async () => {
    const guest = await registry.createUser({ label: 't33-guest' });
    const listing = await freeListing();
    const sessionId = await createSession(host.client, listing.id);
    const open = await openTransaction(
      `select set_config('request.jwt.claims', '{"sub":"${guest.id}","role":"authenticated"}', true);
       select public.create_free_booking('${sessionId}', 1, 0, 'Guest', '081-000-0000')`,
    );
    const pending = remove(sessionId).then((result) => result);
    try {
      await expect.poll(() => open.isBlockingSomeone()).toBe(true);
    } finally {
      await open.commit();
    }
    expect((await pending).error?.message).toMatch(/live Booking/);
    expect(await sessionRow(sessionId)).toMatchObject({
      status: 'open',
      booked_seats: 1,
    });
  });

  it('refuses another Host, a Guest and an anonymous visitor', async () => {
    const s = await bookingIn('cancelled');
    const before = await sessionRow(s.sessionId);
    for (const client of [
      otherHost.client,
      s.guest.client,
      createAnonClient(),
    ]) {
      const { error } = await remove(s.sessionId, client);
      expect(error?.code).toBe('42501');
    }
    expect(await sessionRow(s.sessionId)).toEqual(before);
  });

  it('still lets the Host mark a Refund sent', async () => {
    const s = await bookingIn('cancelled_refund_pending');
    await remove(s.sessionId);
    const refunded = await host.client.rpc('host_mark_booking_refunded', {
      p_booking_id: s.bookingId,
    });
    expect(refunded.error).toBeNull();
    expect((await bookingRow(s.bookingId)).status).toBe('refunded');
  });

  it('keeps a Rejected Booking from becoming live again', async () => {
    const s = await bookingIn('rejected');
    await remove(s.sessionId);
    const approved = await host.client.rpc('host_approve_booking', {
      p_booking_id: s.bookingId,
    });
    expect(approved.error?.message).toMatch(/Only pending verification/);
    const replaced = await s.guest.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: s.bookingId,
      p_new_path: await storeSlip(s.guest),
    });
    expect(replaced.error?.message).toMatch(/awaiting verification/);
    expect((await bookingRow(s.bookingId)).status).toBe('rejected');
  });

  describe('through the Listing save', () => {
    async function withCancelledBooking(daysAhead: number) {
      const listing = await freeListing();
      const range = (days: number) => {
        const r = futureIsoRange(days);
        const start = new Date(r.starts_at);
        start.setUTCHours(3, 0, 0, 0);
        return {
          starts_at: start.toISOString(),
          ends_at: new Date(start.getTime() + 7_200_000).toISOString(),
        };
      };
      const removed = await createSession(host.client, listing.id, range(3));
      await createSession(host.client, listing.id, range(4));
      const booked = await book(removed);
      expect(booked.error).toBeNull();
      const cancelled = await booked.guest.client.rpc('guest_cancel_booking', {
        p_booking_id: booked.data!.id,
      });
      expect(cancelled.error).toBeNull();
      if (daysAhead < 0) {
        const moved = await admin
          .from('sessions')
          .update(range(daysAhead))
          .eq('id', removed);
        expect(moved.error).toBeNull();
      }
      return { listing, removed, range };
    }

    async function save(slug: string, removed: string) {
      const read = await fetchMyListingBySlug(slug, { client: host.client });
      const listing = read.listing!;
      const values = buildWizardFormValuesFromListing(listing, read.studio);
      const gone = listing.sessions!.find((s) => s.id === removed)!;
      const sessionTimes = { ...values.sessionTimes };
      delete sessionTimes[gone.dateIso];
      return updateListingWithSessions(
        listing.id!,
        {
          ownerId: host.id,
          ...buildWizardSubmissionInput(
            { ...values, sessionTimes, description: 'New description.' },
            'published',
            read.studio,
          ),
          loadedSessions: listing.sessions!.map(({ id, startsAt }) => ({
            id,
            startsAt,
          })),
          removedSessionTimes: [`${gone.dateIso}|${gone.startTime}`],
        },
        { client: host.client },
      );
    }

    it('saves in one try, and the same time can be added again', async () => {
      const s = await withCancelledBooking(3);
      const saved = await save(s.listing.slug, s.removed);
      expect(saved.error).toBeNull();
      expect(saved.listing?.about.intro).toBe('New description.');
      expect(saved.listing?.sessions?.map((x) => x.id)).not.toContain(
        s.removed,
      );
      expect((await sessionRow(s.removed))?.status).toBe('cancelled');

      const again = await createSession(host.client, s.listing.id, s.range(3));
      expect(again).not.toBe(s.removed);
    });

    it('publishes a Draft whose past date has a cancelled Booking', async () => {
      const s = await withCancelledBooking(-3);
      const draft = await admin
        .from('listings')
        .update({ status: 'paused' })
        .eq('id', s.listing.id);
      expect(draft.error).toBeNull();

      const published = await save(s.listing.slug, s.removed);
      expect(published.error).toBeNull();
      expect(published.listing?.status).toBe('published');
      expect(published.listing?.sessions).toHaveLength(1);
      expect((await sessionRow(s.removed))?.status).toBe('cancelled');
    });
  });
});
