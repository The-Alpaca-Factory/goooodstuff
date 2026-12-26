import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildGuestListCsv } from '../../src/utils/guestListCsv';
import { searchGuestBookings } from '../../src/utils/hostGuestsBuckets';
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
  sessionRow,
  studioRow,
} from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';
import {
  ACCEPTED_MAPS_URLS,
  REFUSED_MAPS_URLS,
} from '../helpers/googleMapsUrls';
import {
  deleteListing,
  duplicateListing,
  fetchMyListingBySlug,
  fetchMyStudioListings,
} from '../../src/services/hostListingsService';
import { fetchMyBookings } from '../../src/services/bookingsService';
import { fetchMyNotifications } from '../../src/services/notificationsService';
import {
  fetchHostStudioBookingSummaries,
  fetchListingBookingsForHost,
} from '../../src/services/hostGuestsService';
import hostErrors from '../../src/i18n/locales/en/hostErrors';

const MAPS_ERROR =
  'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).';

const admin = createAdminClient();
const registry = new TestUserRegistry(admin);
let platformAdmin: TestUserContext;

beforeAll(async () => {
  platformAdmin = await registry.createUser({
    label: 't27-admin',
    isAdmin: true,
  });
});

afterAll(async () => {
  await registry.cleanupAll();
});

async function setup(listing: Record<string, unknown> = {}) {
  const host = await registry.createUser({ label: 't27-host' });
  const guest = await registry.createUser({ label: 't27-guest' });
  const studioId = await createStudio(host, { approvedBy: platformAdmin });
  const created = await createListing(host.client, studioId, listing);
  const sessionId = await createSession(host.client, created.id);
  return {
    host,
    guest,
    studioId,
    listingId: created.id,
    slug: created.slug,
    sessionId,
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

function bookFree(s: Setup, guest = s.guest) {
  return guest.client.rpc('create_free_booking', {
    p_session_id: s.sessionId,
    p_adults: 1,
    p_youths: 0,
    p_guest_name: 'Nok',
    p_guest_contact: '0812345678',
  });
}

async function booked(s: Setup, status = 'confirmed') {
  const { data, error } = await bookFree(s);
  if (error) throw new Error(error.message);
  const id = (data as { id: string }).id;
  if (status !== 'confirmed') {
    const { error: statusError } = await admin
      .from('bookings')
      .update({ status })
      .eq('id', id);
    if (statusError) throw new Error(statusError.message);
  }
  return id;
}

async function endSession(sessionId: string) {
  const { error } = await admin
    .from('sessions')
    .update(futureIsoRange(-3))
    .eq('id', sessionId);
  if (error) throw new Error(error.message);
}

async function statusOf(listingId: string) {
  const { data } = await admin
    .from('listings')
    .select('status')
    .eq('id', listingId)
    .maybeSingle();
  return data?.status ?? null;
}

// The live frontend sends exactly this
const plainDelete = (s: Setup) =>
  s.host.client.from('listings').delete().eq('id', s.listingId);

describe('#693: deleting a Listing keeps its Bookings', () => {
  it.each([
    ['pending_verification', hostErrors.deletePending, 'pendingSlipsCount'],
    ['cancelled_refund_pending', hostErrors.deleteRefund, 'refundPendingCount'],
    ['confirmed', hostErrors.deleteUpcoming, 'upcomingConfirmedCount'],
  ] as const)('refuses while a Booking is %s', async (status, message, key) => {
    const s = await setup();
    const bookingId = await booked(s, status);

    const { error } = await plainDelete(s);
    expect(error?.message).toBe(message);
    const summaries = await fetchHostStudioBookingSummaries(s.studioId, {
      client: s.host.client,
    });
    expect(summaries.summariesByListingId[s.listingId]?.[key]).toBe(1);
    expect(await statusOf(s.listingId)).toBe('published');
    const { data } = await admin
      .from('bookings')
      .select('id')
      .eq('id', bookingId);
    expect(data).toHaveLength(1);
  });

  it('removes a Listing with no Bookings', async () => {
    const s = await setup();
    expect((await plainDelete(s)).error).toBeNull();
    expect(await statusOf(s.listingId)).toBeNull();
  });

  it.each(['confirmed', 'checked_in', 'cancelled', 'rejected', 'refunded'])(
    'hides a Listing with a past %s Booking, and the Guest keeps it',
    async (status) => {
      const s = await setup();
      const bookingId = await booked(s, status);
      await endSession(s.sessionId);

      const result = await deleteListing(s.listingId, {
        client: s.host.client,
      });
      expect(result.error).toBeNull();
      expect(await statusOf(s.listingId)).toBe('deleted');

      const mine = await fetchMyBookings(s.guest.client);
      const booking = mine.bookings.find((b) => b.id === bookingId);
      expect(booking?.activityTitle).toBe('Integration listing');
      expect(booking?.ticketCode).toBeTruthy();
      expect(booking?.activitySlug).toBe('');
    },
  );

  it('keeps the Studio readable for its Guest after the last free Listing goes', async () => {
    const host = await registry.createUser({ label: 't27-unapproved' });
    const guest = await registry.createUser({ label: 't27-unapproved-guest' });
    const stranger = await registry.createUser({ label: 't27-no-booking' });
    const mapsUrl = 'https://maps.app.goo.gl/studio-default';
    const studioId = await createStudio(host, {
      overrides: {
        name: 'Unapproved Lab',
        default_google_maps_url: mapsUrl,
      },
    });
    const listing = await createListing(host.client, studioId);
    const sessionId = await createSession(host.client, listing.id);
    const s = {
      host,
      guest,
      studioId,
      listingId: listing.id,
      slug: listing.slug,
      sessionId,
    };
    // A free Booking writes no notification, an approved one does
    const bookingId = await booked(s, 'pending_verification');
    await admin
      .from('bookings')
      .update({ status: 'confirmed' })
      .eq('id', bookingId);
    await endSession(sessionId);
    expect((await plainDelete(s)).error).toBeNull();
    expect(await statusOf(listing.id)).toBe('deleted');

    const mine = await fetchMyBookings(guest.client);
    expect(mine.bookings[0]).toMatchObject({
      hostName: 'Unapproved Lab',
      mapUrl: mapsUrl,
    });
    const { notifications } = await fetchMyNotifications(
      guest.id,
      guest.client,
    );
    expect(notifications[0]?.studioName).toBe('Unapproved Lab');

    for (const client of [stranger.client, createAnonClient()]) {
      const { data } = await client
        .from('studios')
        .select('id')
        .eq('id', studioId);
      expect(data).toEqual([]);
    }
    for (const column of [
      'host_contact',
      'verification_link',
      'verification_note',
      'verification_documents',
      'rejection_note',
      'default_promptpay_qr_url',
      'default_promptpay_account_name',
      'default_promptpay_id',
      'default_promptpay_target',
      'default_promptpay_target_type',
    ]) {
      const { error } = await guest.client
        .from('studios')
        .select(column)
        .eq('id', studioId);
      expect(error?.code, column).toBe('42501');
    }
  });

  it('leaves a deleted Listing out of public and Host reads', async () => {
    const s = await setup();
    await booked(s);
    await endSession(s.sessionId);
    await createSession(s.host.client, s.listingId);
    await plainDelete(s);

    const anon = createAnonClient();
    const stranger = await registry.createUser({ label: 't27-stranger' });
    for (const client of [anon, stranger.client, s.host.client]) {
      for (const table of ['listings', 'public_listings']) {
        const column = table === 'listings' ? 'id' : 'slug';
        const value = table === 'listings' ? s.listingId : s.slug;
        const { data } = await client
          .from(table)
          .select('slug')
          .eq(column, value);
        expect(data).toEqual([]);
      }
    }
    const options = { client: s.host.client };
    expect((await fetchMyStudioListings(options)).listings).toEqual([]);
    expect((await fetchMyListingBySlug(s.slug, options)).listing).toBeNull();
    expect((await duplicateListing(s.listingId, options)).listing).toBeNull();
  });

  it('keeps a deleted Listing out of an admin Host Studio', async () => {
    const s = await setup();
    await booked(s);
    await endSession(s.sessionId);
    await admin.from('profiles').update({ is_admin: true }).eq('id', s.host.id);
    await plainDelete(s);

    const options = { client: s.host.client };
    expect((await fetchMyStudioListings(options)).listings).toEqual([]);
    expect((await fetchMyListingBySlug(s.slug, options)).listing).toBeNull();
  });

  it('cannot be booked, edited, published or given Sessions again', async () => {
    const s = await setup();
    await booked(s);
    await endSession(s.sessionId);
    const openSession = await createSession(s.host.client, s.listingId);
    await plainDelete(s);

    const other = await registry.createUser({ label: 't27-late' });
    const late = await bookFree({ ...s, sessionId: openSession }, other);
    expect(late.error?.message).toMatch(/not currently open/);

    const edit = await s.host.client
      .from('listings')
      .update({ status: 'published', title: 'Back again' })
      .eq('id', s.listingId)
      .select('id');
    expect(edit.data ?? []).toEqual([]);
    expect(await statusOf(s.listingId)).toBe('deleted');

    const insert = await s.host.client
      .from('sessions')
      .insert(sessionRow(s.listingId));
    expect(insert.error).not.toBeNull();

    for (const [name, args] of [
      ['host_update_session', { p_session_id: openSession, p_capacity: 12 }],
      [
        'host_set_session_full',
        { p_session_id: openSession, p_marked_full: false },
      ],
      [
        'host_cancel_session',
        { p_session_id: openSession, p_reason: 'No longer' },
      ],
      [
        'host_add_walk_in_guest',
        {
          p_session_id: openSession,
          p_guest_name: 'Walk',
          p_guest_contact: '0812345678',
          p_adults: 1,
          p_youths: 0,
        },
      ],
    ] as const) {
      const { error } = await s.host.client.rpc(name, args);
      expect(error?.message, name).toMatch(/not currently open/);
    }
  });

  it('does not let a Host set the deleted status by hand', async () => {
    const s = await setup();
    await booked(s);
    const update = await s.host.client
      .from('listings')
      .update({ status: 'deleted' })
      .eq('id', s.listingId);
    expect(update.error).not.toBeNull();
    const insert = await s.host.client
      .from('listings')
      .insert(listingRow(s.studioId, { status: 'deleted' }));
    expect(insert.error).not.toBeNull();
  });

  it('refuses without waiting while a Booking holds the Session', async () => {
    const s = await setup();
    const open = await openTransaction(
      `select 1 from public.sessions where id = '${s.sessionId}' for update`,
    );
    try {
      const { error } = await plainDelete(s);
      expect(error?.message).toBe(hostErrors.deleteBusy);
    } finally {
      await open.commit();
    }
  });

  it('refuses a free Booking that waited for the delete', async () => {
    const s = await setup();
    await booked(s);
    await endSession(s.sessionId);
    const openSession = await createSession(s.host.client, s.listingId);
    const other = await registry.createUser({ label: 't27-race' });

    const open = await openTransaction(
      `delete from public.listings where id = '${s.listingId}'`,
    );
    const pending = bookFree({ ...s, sessionId: openSession }, other).then(
      (result) => result,
    );
    try {
      await expect.poll(() => open.isBlockingSomeone()).toBe(true);
    } finally {
      await open.commit();
    }
    expect((await pending).error?.message).toMatch(/not currently open/);
  });

  it.each([
    ['a Host', 'host'],
    ['a Guest', 'guest'],
  ] as const)('still deletes the User account of %s', async (_, who) => {
    const s = await setup();
    await booked(s);
    await endSession(s.sessionId);
    await plainDelete(s);
    const { error } = await admin.auth.admin.deleteUser(s[who].id);
    expect(error).toBeNull();
  });

  it('still deletes a Host account with an open Booking', async () => {
    const s = await setup();
    await booked(s);
    const { error } = await admin.auth.admin.deleteUser(s.host.id);
    expect(error).toBeNull();
    expect(await statusOf(s.listingId)).toBeNull();
  });
});

describe('#698: only Google Maps links', () => {
  let s: Setup;
  beforeAll(async () => {
    s = await setup();
  });

  const write = (url: string) =>
    Promise.all([
      s.host.client
        .from('listings')
        .update({ google_maps_url: url })
        .eq('id', s.listingId),
      s.host.client
        .from('studios')
        .update({ default_google_maps_url: url })
        .eq('id', s.studioId),
    ]);

  it.each(ACCEPTED_MAPS_URLS)('accepts %s', async (url) => {
    for (const { error } of await write(url)) expect(error).toBeNull();
  });

  it.each(REFUSED_MAPS_URLS)('refuses %s', async (url) => {
    for (const { error } of await write(url)) expect(error).not.toBeNull();
  });

  it('refuses a new row and names the field rule', async () => {
    const listing = await s.host.client
      .from('listings')
      .insert(
        listingRow(s.studioId, { google_maps_url: 'https://example.com/a' }),
      );
    expect(listing.error?.message).toBe(MAPS_ERROR);
    const owner = await registry.createUser({ label: 't27-new-studio' });
    const studio = await owner.client
      .from('studios')
      .insert(
        studioRow(owner, { default_google_maps_url: 'https://example.com/a' }),
      );
    expect(studio.error?.message).toBe(MAPS_ERROR);
  });

  it('lets an old row with another link change in other ways', async () => {
    const old = await setup();
    const open = await openTransaction(
      `set local session_replication_role = replica;
       update public.listings set google_maps_url = 'https://example.com/old'
        where id = '${old.listingId}';
       update public.studios set default_google_maps_url = 'https://example.com/old'
        where id = '${old.studioId}'`,
    );
    await open.commit();

    const listing = await old.host.client
      .from('listings')
      .update({ title: 'New', google_maps_url: 'https://example.com/old' })
      .eq('id', old.listingId);
    expect(listing.error).toBeNull();
    const studio = await old.host.client
      .from('studios')
      .update({ name: 'New' })
      .eq('id', old.studioId);
    expect(studio.error).toBeNull();

    await booked(old);
    await endSession(old.sessionId);
    expect((await plainDelete(old)).error).toBeNull();
    expect(await statusOf(old.listingId)).toBe('deleted');
  });
});

describe('#700: a Host cannot read a Guest profile', () => {
  it('returns no row to the Host and keeps the Guest List', async () => {
    const s = await setup();
    await booked(s);

    const hostRead = await s.host.client
      .from('profiles')
      .select('id')
      .eq('id', s.guest.id);
    expect(hostRead.data).toEqual([]);
    for (const user of [s.guest, platformAdmin]) {
      const { data } = await user.client
        .from('profiles')
        .select('id, email')
        .eq('id', s.guest.id);
      expect(data).toHaveLength(1);
    }

    const list = await fetchListingBookingsForHost(s.listingId, {
      client: s.host.client,
    });
    expect(list.error).toBeNull();
    expect(list.bookings[0]).toMatchObject({
      guestName: 'Nok',
      guestContact: '0812345678',
    });
  });

  const emailOf = (client: typeof admin, bookingId: string) =>
    client
      .from('bookings')
      .select('id, email:booking_guest_email')
      .eq('id', bookingId);

  it('gives the Studio owner the Guest account email and nothing else', async () => {
    const s = await setup();
    const bookingId = await booked(s);

    const owner = await emailOf(s.host.client, bookingId);
    expect(owner.data).toEqual([{ id: bookingId, email: s.guest.email }]);
    const list = await fetchListingBookingsForHost(s.listingId, {
      client: s.host.client,
    });
    expect(list.bookings[0]).toMatchObject({
      guestEmail: s.guest.email,
      guestProfileEmail: s.guest.email,
    });
    expect(searchGuestBookings(list.bookings, s.guest.email)).toHaveLength(1);
    // The CSV falls back to the email when the Booking has no contact
    expect(
      buildGuestListCsv([{ ...list.bookings[0], guestContact: '' }]),
    ).toContain(s.guest.email);

    // A caller can send any row: only the id counts, and the owner check is on the stored Booking
    const forged = await setup();
    const rpc = await forged.host.client.rpc('booking_guest_email', {
      b: { id: bookingId, studio_id: forged.studioId },
    });
    expect(rpc.data).toBeNull();
  });

  it('gives the email to no other Host, no other Guest, and no Visitor', async () => {
    const s = await setup();
    const bookingId = await booked(s);
    const other = await setup();

    for (const client of [other.host.client, other.guest.client]) {
      const { data } = await emailOf(client, bookingId);
      expect(data).toEqual([]);
      const rpc = await client.rpc('booking_guest_email', {
        b: { id: bookingId },
      });
      expect(rpc.data).toBeNull();
    }
    // The Guest reads their own Booking, but the value is for the Host
    const own = await emailOf(s.guest.client, bookingId);
    expect(own.data).toEqual([{ id: bookingId, email: null }]);
    const anon = await createAnonClient().rpc('booking_guest_email', {
      b: { id: bookingId },
    });
    expect(anon.error).not.toBeNull();
  });
});

describe('#708: one-way status and an empty new Session', () => {
  it('refuses Published to Draft', async () => {
    const s = await setup();
    const { error } = await s.host.client
      .from('listings')
      .update({ status: 'paused' })
      .eq('id', s.listingId);
    expect(error?.message).toBe(
      'Published workshops cannot be reverted to Draft.',
    );
    expect(await statusOf(s.listingId)).toBe('published');
  });

  it('refuses a new Session with booked Seats from a signed-in User', async () => {
    const s = await setup();
    const { error } = await s.host.client
      .from('sessions')
      .insert(sessionRow(s.listingId, { booked_seats: 3 }));
    expect(error?.message).toMatch(/no booked seats/);
  });
});
