import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  futureIsoRange,
} from './helpers/fixtures';
import {
  createFreeBooking,
  createPaidBooking,
  TRANSFER_SLIPS_BUCKET,
  uploadTransferSlip,
} from '../../src/services/bookingsService';
import {
  addHostWalkInGuest,
  approveHostBooking,
  rejectHostBooking,
} from '../../src/services/hostGuestsService';
import {
  guestCancelBooking,
  hostCancelSession,
  hostMarkBookingRefunded,
} from '../../src/services/cancellationService';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('T22 (#559): Notification rows for Booking and Host Verification events', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  const slipPaths: string[] = [];
  const bookingIds: string[] = [];

  let host: TestUserContext;
  let platformAdmin: TestUserContext;
  let guest: TestUserContext;
  let other: TestUserContext;
  let studioId = '';
  let listingId = '';
  let freeListingId = '';

  beforeAll(async () => {
    host = await registry.createUser({ label: 't22-host' });
    platformAdmin = await registry.createUser({
      label: 't22-admin',
      isAdmin: true,
    });
    other = await registry.createUser({ label: 't22-other' });

    studioId = await createStudio(host, { approvedBy: platformAdmin });

    const paid = await createListing(host.client, studioId, {
      price: 1200,
      cancellation_policy: 'free_24h',
      promptpay_account_name: 'T22 Studio',
      promptpay_id: '081-222-3333',
    });
    listingId = paid.id;
    const free = await createListing(host.client, studioId, {
      price: 0,
      cancellation_policy: 'free_24h',
    });
    freeListingId = free.id;
  });

  // A new Guest per test keeps each one under the Booking rate limit
  beforeEach(async () => {
    guest = await registry.createUser({ label: 't22-guest' });
  });

  afterAll(async () => {
    if (bookingIds.length > 0) {
      await admin.from('bookings').delete().in('id', bookingIds);
    }
    if (studioId)
      await admin.from('bookings').delete().eq('studio_id', studioId);
    if (slipPaths.length > 0) {
      await admin.storage.from(TRANSFER_SLIPS_BUCKET).remove(slipPaths);
    }
    await registry.cleanupAll();
  });

  const newSession = (forListing: string, capacity = 4) =>
    createSession(host.client, forListing, {
      ...futureIsoRange(0, 72, 2),
      capacity,
    });

  async function bookPaid(user: TestUserContext, sessionId: string) {
    const up = await uploadTransferSlip(
      new Blob([TINY_PNG_BYTES], { type: 'image/png' }),
      't22.png',
      user.client,
    );
    expect(up.error).toBeNull();
    slipPaths.push(up.path!);
    const res = await createPaidBooking(
      {
        sessionId,
        adults: 1,
        youths: 0,
        guestName: 'T22 Guest',
        guestContact: '089-123-4567',
        transferSlipPath: up.path!,
      },
      { client: user.client, notifier: null },
    );
    expect(res.error).toBeNull();
    bookingIds.push(res.booking!.id);
    return res.booking!.id;
  }

  async function rowsFor(bookingId: string) {
    const { data, error } = await admin
      .from('notifications')
      .select('recipient_id, event')
      .eq('booking_id', bookingId)
      .order('created_at');
    expect(error).toBeNull();
    return data ?? [];
  }

  it('writes slip_uploaded for the Host when a paid Booking is created', async () => {
    const id = await bookPaid(guest, await newSession(listingId));
    expect(await rowsFor(id)).toEqual([
      { recipient_id: host.id, event: 'slip_uploaded' },
    ]);
  });

  it('writes slip_uploaded for the Host when slip_replaced_at changes', async () => {
    const id = await bookPaid(guest, await newSession(listingId));
    const { error } = await admin
      .from('bookings')
      .update({ slip_replaced_at: new Date().toISOString() })
      .eq('id', id);
    expect(error).toBeNull();
    expect((await rowsFor(id)).map((r) => r.event)).toEqual([
      'slip_uploaded',
      'slip_uploaded',
    ]);
  });

  it('writes booking_approved for the Guest when the Host confirms', async () => {
    const id = await bookPaid(guest, await newSession(listingId));
    const res = await approveHostBooking(id, {
      client: host.client,
      notifier: null,
    });
    expect(res.error).toBeNull();
    expect(await rowsFor(id)).toEqual([
      { recipient_id: host.id, event: 'slip_uploaded' },
      { recipient_id: guest.id, event: 'booking_approved' },
    ]);
  });

  it('writes booking_rejected for the Guest when the Host rejects', async () => {
    const id = await bookPaid(guest, await newSession(listingId));
    const res = await rejectHostBooking(id, 'Wrong amount', {
      client: host.client,
      notifier: null,
    });
    expect(res.error).toBeNull();
    expect((await rowsFor(id)).slice(1)).toEqual([
      { recipient_id: guest.id, event: 'booking_rejected' },
    ]);
  });

  it('writes guest_cancelled for the Host, and only that, when the Guest cancels', async () => {
    const id = await bookPaid(guest, await newSession(listingId));
    await approveHostBooking(id, { client: host.client, notifier: null });
    const res = await guestCancelBooking(id, {
      client: guest.client,
      notifier: null,
    });
    expect(res.error).toBeNull();
    const events = await rowsFor(id);
    expect(events.slice(2)).toEqual([
      { recipient_id: host.id, event: 'guest_cancelled' },
    ]);
  });

  it('writes session_cancelled for the Guest, and no guest_cancelled, when the Host cancels the Session', async () => {
    const sessionId = await newSession(listingId);
    const id = await bookPaid(guest, sessionId);
    await approveHostBooking(id, { client: host.client, notifier: null });
    const res = await hostCancelSession(sessionId, 'Kiln broke', {
      client: host.client,
      notifier: null,
    });
    expect(res.error).toBeNull();
    const events = await rowsFor(id);
    expect(events.slice(2)).toEqual([
      { recipient_id: guest.id, event: 'session_cancelled' },
    ]);
    expect(events.map((r) => r.event)).not.toContain('guest_cancelled');
  });

  it('tells a Booking cancelled before its Session apart from one cancelled after it', async () => {
    // The trigger reads the Session status: if host_cancel_session cancelled Bookings first, this would write guest_cancelled
    const sessionId = await newSession(listingId);
    const id = await bookPaid(guest, sessionId);
    const { error: bookingFirst } = await admin
      .from('bookings')
      .update({ status: 'cancelled_refund_pending' })
      .eq('id', id);
    expect(bookingFirst).toBeNull();
    expect((await rowsFor(id)).map((r) => r.event)).toContain(
      'guest_cancelled',
    );

    const second = await bookPaid(guest, await newSession(listingId));
    const { data: row } = await admin
      .from('bookings')
      .select('session_id')
      .eq('id', second)
      .single();
    await admin
      .from('sessions')
      .update({ status: 'cancelled', cancel_reason: 'x', booked_seats: 0 })
      .eq('id', row!.session_id);
    await admin
      .from('bookings')
      .update({ status: 'cancelled_refund_pending' })
      .eq('id', second);
    expect((await rowsFor(second)).map((r) => r.event)).toEqual([
      'slip_uploaded',
      'session_cancelled',
    ]);
  });

  it('writes booking_refunded for the Guest when the Host marks a Refund sent', async () => {
    const sessionId = await newSession(listingId);
    const id = await bookPaid(guest, sessionId);
    await approveHostBooking(id, { client: host.client, notifier: null });
    await hostCancelSession(sessionId, 'Kiln broke', {
      client: host.client,
      notifier: null,
    });
    const res = await hostMarkBookingRefunded(id, {
      client: host.client,
      notifier: null,
    });
    expect(res.error).toBeNull();
    expect((await rowsFor(id)).map((r) => r.event)).toEqual([
      'slip_uploaded',
      'booking_approved',
      'session_cancelled',
      'booking_refunded',
    ]);
  });

  it('writes no Guest row for a Free Listing Booking, and no row at all on insert', async () => {
    const res = await createFreeBooking(
      {
        sessionId: await newSession(freeListingId),
        adults: 1,
        youths: 0,
        guestName: 'T22 Guest',
        guestContact: '089-123-4567',
      },
      guest.client,
    );
    expect(res.error).toBeNull();
    bookingIds.push(res.booking!.id);
    expect(res.booking!.status).toBe('confirmed');
    expect(await rowsFor(res.booking!.id)).toEqual([]);
  });

  it('writes no Guest row for a Walk-in Guest when the Host cancels the Session', async () => {
    const sessionId = await newSession(listingId);
    const walkIn = await addHostWalkInGuest(
      { sessionId, guestName: 'Walk In', adults: 1, youths: 0 },
      host.client,
    );
    expect(walkIn.error).toBeNull();
    const id = walkIn.booking!.id;
    expect(walkIn.booking!.guest_user_id).toBeNull();
    const res = await hostCancelSession(sessionId, 'Rain', {
      client: host.client,
      notifier: null,
    });
    expect(res.error).toBeNull();
    expect(await rowsFor(id)).toEqual([]);
  });

  it('writes host_approved and host_rejected for the Studio owner', async () => {
    // Own Studio: the tests run in random order and a rejected Studio cannot take bookings
    const owner = await registry.createUser({ label: 't22-verif-host' });
    const ownStudioId = await createStudio(owner, {
      approvedBy: platformAdmin,
    });
    const { error: rejectError } = await platformAdmin.client
      .from('studios')
      .update({ verification_status: 'rejected' })
      .eq('id', ownStudioId);
    expect(rejectError).toBeNull();
    // An update that leaves the status unchanged writes nothing
    await admin
      .from('studios')
      .update({ name: 'T22 renamed' })
      .eq('id', ownStudioId);

    const { data } = await admin
      .from('notifications')
      .select('recipient_id, event, booking_id')
      .eq('studio_id', ownStudioId)
      .order('created_at');
    expect(data).toEqual([
      { recipient_id: owner.id, event: 'host_approved', booking_id: null },
      { recipient_id: owner.id, event: 'host_rejected', booking_id: null },
    ]);
  });

  describe('RLS and read RPCs', () => {
    // A new Booking gives the Host one unread row, found by its Booking so the tests do not share rows
    async function freshHostRow() {
      const bookingId = await bookPaid(guest, await newSession(listingId));
      const { data } = await admin
        .from('notifications')
        .select('id')
        .eq('booking_id', bookingId)
        .eq('recipient_id', host.id)
        .single();
      return { id: data!.id, bookingId };
    }
    const readAt = async (id: string) => {
      const { data } = await admin
        .from('notifications')
        .select('read_at')
        .eq('id', id)
        .single();
      return data!.read_at;
    };

    it('lets a User read only their own rows', async () => {
      const { id } = await freshHostRow();
      const mine = await host.client
        .from('notifications')
        .select('id')
        .eq('id', id);
      expect(mine.data).toHaveLength(1);
      const theirs = await other.client
        .from('notifications')
        .select('id')
        .eq('id', id);
      expect(theirs.error).toBeNull();
      expect(theirs.data).toEqual([]);
      const guestSees = await guest.client.from('notifications').select('id');
      expect(guestSees.data?.map((r) => r.id)).not.toContain(id);
    });

    it('blocks insert, update and delete by a User', async () => {
      const { id } = await freshHostRow();
      const insert = await host.client
        .from('notifications')
        .insert({ recipient_id: host.id, event: 'slip_uploaded' });
      expect(insert.error).toBeTruthy();

      for (const user of [host, other]) {
        await user.client
          .from('notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('id', id);
        await user.client.from('notifications').delete().eq('id', id);
      }
      expect(await readAt(id)).toBeNull();
      const { data } = await admin
        .from('notifications')
        .select('id')
        .eq('id', id);
      expect(data).toHaveLength(1);
    });

    it('mark_notification_read sets read_at once, only for the caller', async () => {
      const { id } = await freshHostRow();
      const foreign = await other.client.rpc('mark_notification_read', {
        p_id: id,
      });
      expect(foreign.error).toBeNull();
      expect(await readAt(id)).toBeNull();

      const first = await host.client.rpc('mark_notification_read', {
        p_id: id,
      });
      expect(first.error).toBeNull();
      const firstRead = await readAt(id);
      expect(firstRead).toBeTruthy();

      await host.client.rpc('mark_notification_read', { p_id: id });
      expect(await readAt(id)).toBe(firstRead);
    });

    it('mark_all_notifications_read marks only the caller rows and keeps old read_at', async () => {
      const readRow = await freshHostRow();
      await host.client.rpc('mark_notification_read', { p_id: readRow.id });
      const earlier = await readAt(readRow.id);
      const unreadRow = await freshHostRow();
      const guestRow = await bookPaid(guest, await newSession(listingId));
      await approveHostBooking(guestRow, {
        client: host.client,
        notifier: null,
      });
      const { data: guestUnread } = await admin
        .from('notifications')
        .select('id')
        .eq('booking_id', guestRow)
        .eq('recipient_id', guest.id)
        .single();

      const res = await host.client.rpc('mark_all_notifications_read');
      expect(res.error).toBeNull();

      expect(await readAt(unreadRow.id)).toBeTruthy();
      expect(await readAt(readRow.id)).toBe(earlier);
      expect(await readAt(guestUnread!.id)).toBeNull();
    });
  });
});
