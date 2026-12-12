import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

function futureRange(daysAhead: number) {
  const start = new Date(Date.now() + daysAhead * 86_400_000 + 4 * 3_600_000);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  return { starts_at: start.toISOString(), ends_at: end.toISOString() };
}

describe('T15 (#320): Slip Check table, system RPCs and slip replacement', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  const run = crypto.randomBytes(4).toString('hex');

  let host: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let stranger: TestUserContext;
  let adminUser: TestUserContext;
  let studioId = '';
  let listingId = '';
  let sessionCount = 0;
  const bookingIds: string[] = [];

  // A Guest may hold one pending Booking per Session, so each Booking gets its own Session
  async function newSession(): Promise<string> {
    sessionCount += 1;
    const { data, error } = await host.client
      .from('sessions')
      .insert({
        listing_id: listingId,
        ...futureRange(3 + sessionCount),
        capacity: 4,
        status: 'open',
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`session: ${error?.message}`);
    return data.id;
  }

  async function book(
    guest: TestUserContext,
    seats = 1,
    sessionId?: string,
  ): Promise<string> {
    sessionId ??= await newSession();
    const { data, error } = await guest.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: seats,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '081-000-0000',
      p_transfer_slip_path: `${guest.id}/slip-${run}-${bookingIds.length}.jpg`,
    });
    if (error || !data) throw new Error(`booking failed: ${error?.message}`);
    bookingIds.push(data.id);
    return data.id;
  }

  async function verification(
    bookingId: string,
    status: string,
    providerRef: string | null,
  ): Promise<string> {
    const { data, error } = await admin
      .from('payment_verifications')
      .insert({
        booking_id: bookingId,
        provider: 'slip2go',
        status,
        provider_ref: providerRef,
        amount: 500,
        raw_code: '200000',
      })
      .select('id')
      .single();
    if (error || !data)
      throw new Error(`verification failed: ${error?.message}`);
    return data.id;
  }

  async function sessionSeats(sessionId: string): Promise<{
    booked_seats: number;
    status: string;
  }> {
    const { data } = await admin
      .from('sessions')
      .select('booked_seats, status')
      .eq('id', sessionId)
      .single();
    return data as { booked_seats: number; status: string };
  }

  beforeAll(async () => {
    host = await registry.createUser({
      label: 't15-host',
      displayName: 'T15 Host',
    });
    guestA = await registry.createUser({
      label: 't15-guest-a',
      displayName: 'Guest A',
    });
    guestB = await registry.createUser({
      label: 't15-guest-b',
      displayName: 'Guest B',
    });
    stranger = await registry.createUser({
      label: 't15-stranger',
      displayName: 'Stranger',
    });
    adminUser = await registry.createUser({
      label: 't15-admin',
      isAdmin: true,
    });

    const { data: studio, error: studioErr } = await host.client
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `T15 Studio ${run}`,
        bio: 'Slip check studio',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();
    if (studioErr || !studio) throw new Error(`studio: ${studioErr?.message}`);
    studioId = studio.id;
    await adminUser.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', studioId);

    const { data: listing, error: listingErr } = await host.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: `t15-${run}-slip-check`,
        title: 'T15 Slip Check Class',
        tagline: 'Slip check',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'free_24h',
        promptpay_qr_url: 'https://example.com/qr.png',
        promptpay_id: '0812345678',
        status: 'published',
      })
      .select('id')
      .single();
    if (listingErr || !listing)
      throw new Error(`listing: ${listingErr?.message}`);
    listingId = listing.id;
  });

  afterAll(async () => {
    if (studioId)
      await admin.from('bookings').delete().eq('studio_id', studioId);
    await registry.cleanupAll();
  });

  it('lets only the Guest and the Studio owner read verification rows, and no client write them', async () => {
    const bookingId = await book(guestA);
    await verification(bookingId, 'mismatch', 'READ1');

    for (const reader of [guestA, host]) {
      const { data } = await reader.client
        .from('payment_verifications')
        .select('status')
        .eq('booking_id', bookingId);
      expect(data).toEqual([{ status: 'mismatch' }]);
    }
    const { data: hidden } = await stranger.client
      .from('payment_verifications')
      .select('id')
      .eq('booking_id', bookingId);
    expect(hidden).toEqual([]);

    for (const actor of [guestA, host, stranger]) {
      const insert = await actor.client.from('payment_verifications').insert({
        booking_id: bookingId,
        provider: 'slip2go',
        status: 'passed',
        provider_ref: 'FORGED',
      });
      expect(insert.error).not.toBeNull();
      const update = await actor.client
        .from('payment_verifications')
        .update({ status: 'passed' })
        .eq('booking_id', bookingId);
      expect(update.data ?? []).toEqual([]);
      await actor.client
        .from('payment_verifications')
        .delete()
        .eq('booking_id', bookingId);
    }
    const { data: stillThere } = await admin
      .from('payment_verifications')
      .select('status')
      .eq('booking_id', bookingId);
    expect(stillThere).toEqual([{ status: 'mismatch' }]);
  });

  it('refuses system RPCs to Guests, Hosts and anon, and allows the service role', async () => {
    const bookingId = await book(guestB);
    const verificationId = await verification(
      bookingId,
      'passed',
      `SYS-${run}`,
    );

    for (const actor of [guestB, host]) {
      const confirm = await actor.client.rpc('system_confirm_booking', {
        p_booking_id: bookingId,
        p_verification_id: verificationId,
      });
      expect(confirm.error).not.toBeNull();
      const reject = await actor.client.rpc('system_reject_duplicate_slip', {
        p_booking_id: bookingId,
        p_verification_id: verificationId,
      });
      expect(reject.error).not.toBeNull();
      const elsewhere = await actor.client.rpc('slip_ref_conflict', {
        p_provider_ref: `SYS-${run}`,
        p_except_booking_id: null,
      });
      expect(elsewhere.error).not.toBeNull();
    }
    const { data: untouched } = await admin
      .from('bookings')
      .select('status')
      .eq('id', bookingId)
      .single();
    expect(untouched?.status).toBe('pending_verification');

    const confirmed = await admin.rpc('system_confirm_booking', {
      p_booking_id: bookingId,
      p_verification_id: verificationId,
    });
    expect(confirmed.error).toBeNull();
    expect(confirmed.data.status).toBe('confirmed');
    expect(confirmed.data.ticket_code).toBeTruthy();

    const again = await admin.rpc('system_confirm_booking', {
      p_booking_id: bookingId,
      p_verification_id: verificationId,
    });
    expect(again.error).not.toBeNull();
  });

  it('refuses to confirm without a passed verification', async () => {
    const bookingId = await book(stranger);
    const mismatchId = await verification(bookingId, 'mismatch', null);
    const result = await admin.rpc('system_confirm_booking', {
      p_booking_id: bookingId,
      p_verification_id: mismatchId,
    });
    expect(result.error).not.toBeNull();
    await admin
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('id', bookingId);
  });

  it('answers slip_ref_in_use with a boolean for signed-in users only', async () => {
    const ref = `INUSE-${run}`;
    const bookingId = await book(guestA);
    await verification(bookingId, 'passed', ref);

    const inUse = await stranger.client.rpc('slip_ref_in_use', {
      p_trans_ref: ref,
    });
    expect(inUse.data).toBe(true);
    const free = await stranger.client.rpc('slip_ref_in_use', {
      p_trans_ref: `FREE-${run}`,
    });
    expect(free.data).toBe(false);

    await admin
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('id', bookingId);
    const afterCancel = await stranger.client.rpc('slip_ref_in_use', {
      p_trans_ref: ref,
    });
    expect(afterCancel.data).toBe(false);
  });

  it('auto-rejects a duplicate slip and releases its seats like a Host rejection', async () => {
    const sessionId = await newSession();
    const before = await sessionSeats(sessionId);
    const bookingId = await book(guestB, 2, sessionId);
    const held = await sessionSeats(sessionId);
    expect(held.booked_seats).toBe(before.booked_seats + 2);

    const verificationId = await verification(
      bookingId,
      'duplicate',
      `DUP-${run}`,
    );
    const rejected = await admin.rpc('system_reject_duplicate_slip', {
      p_booking_id: bookingId,
      p_verification_id: verificationId,
    });
    expect(rejected.error).toBeNull();
    expect(rejected.data.status).toBe('rejected');
    expect(rejected.data.rejection_reason).toBe(
      'This Transfer Slip was already used for another booking',
    );
    expect((await sessionSeats(sessionId)).booked_seats).toBe(
      before.booked_seats,
    );
  });

  it('allows one passed row per bank reference', async () => {
    const first = await book(guestA);
    const second = await book(guestB);
    const ref = `ONCE-${run}`;
    await verification(first, 'passed', ref);
    const { error } = await admin.from('payment_verifications').insert({
      booking_id: second,
      provider: 'slip2go',
      status: 'passed',
      provider_ref: ref,
    });
    expect(error?.code).toBe('23505');
  });

  it('lets the Guest replace the slip once, only after a failed check, in their own folder', async () => {
    const bookingId = await book(guestA);
    const newPath = `${guestA.id}/replacement-${run}.jpg`;

    const early = await guestA.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: newPath,
    });
    expect(early.error).not.toBeNull();

    await verification(bookingId, 'mismatch', null);

    const foreign = await guestA.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: `${guestB.id}/stolen.jpg`,
    });
    expect(foreign.error).not.toBeNull();
    const notOwner = await guestB.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: `${guestB.id}/mine.jpg`,
    });
    expect(notOwner.error).not.toBeNull();

    const replaced = await guestA.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: newPath,
    });
    expect(replaced.error).toBeNull();
    expect(replaced.data.transfer_slip_path).toBe(newPath);
    expect(replaced.data.status).toBe('pending_verification');
    expect(replaced.data.slip_replaced_at).toBeTruthy();

    const second = await guestA.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: `${guestA.id}/again-${run}.jpg`,
    });
    expect(second.error).not.toBeNull();
  });

  it('refuses a replacement after a passed or unchecked result', async () => {
    const bookingId = await book(stranger);
    await verification(bookingId, 'unchecked', null);
    const result = await stranger.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: `${stranger.id}/x.jpg`,
    });
    expect(result.error).not.toBeNull();
  });

  it('rejects path tricks in the slip path for both RPCs', async () => {
    const sessionId = await newSession();
    const tricks = (uid: string, other: string) => [
      `${uid}/../${other}/slip.jpg`,
      `${uid}//slip.jpg`,
      `${uid}/sub/slip.jpg`,
      `${uid}/%2e%2e/slip.jpg`,
      `${uid}/.hidden.jpg`,
    ];
    for (const path of tricks(guestA.id, guestB.id)) {
      const created = await guestA.client.rpc('create_paid_booking', {
        p_session_id: sessionId,
        p_adults: 1,
        p_youths: 0,
        p_guest_name: 'Guest',
        p_guest_contact: '081-000-0000',
        p_transfer_slip_path: path,
      });
      expect(created.error, path).not.toBeNull();
    }

    const bookingId = await book(guestB);
    await verification(bookingId, 'mismatch', null);
    for (const path of tricks(guestB.id, guestA.id)) {
      const replaced = await guestB.client.rpc('guest_replace_transfer_slip', {
        p_booking_id: bookingId,
        p_new_path: path,
      });
      expect(replaced.error, path).not.toBeNull();
    }
  });

  it('reports how a bank reference is linked to other Bookings', async () => {
    const ref = `CONF-${run}`;
    const first = await book(guestA);
    await verification(first, 'passed', ref);
    const second = await book(guestB);
    const status = async (id: string) =>
      (
        await admin.rpc('slip_ref_conflict', {
          p_provider_ref: ref,
          p_except_booking_id: id,
        })
      ).data;

    expect(await status(second)).toBe('active');
    // Reuse after a cancellation is no longer an auto-reject, but it is never auto-confirmed
    await admin
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('id', first);
    expect(await status(second)).toBe('other');
    expect(await status(first)).toBe('none');
  });

  it('matches a hand-approved slip through the untrusted hint, and blocks system confirm', async () => {
    const ref = `HINT-${run}`;
    const sessionA = await newSession();
    const { data: hinted, error } = await guestA.client.rpc(
      'create_paid_booking',
      {
        p_session_id: sessionA,
        p_adults: 1,
        p_youths: 0,
        p_guest_name: 'Guest',
        p_guest_contact: '081-000-0000',
        p_transfer_slip_path: `${guestA.id}/hinted-${run}.jpg`,
        p_transfer_slip_ref_hint: ref,
      },
    );
    expect(error).toBeNull();
    bookingIds.push(hinted.id);
    expect(hinted.transfer_slip_ref_hint).toBe(ref);

    const other = await book(guestB);
    const conflict = await admin.rpc('slip_ref_conflict', {
      p_provider_ref: ref,
      p_except_booking_id: other,
    });
    expect(conflict.data).toBe('hint');

    const passedId = await verification(other, 'passed', ref);
    const confirm = await admin.rpc('system_confirm_booking', {
      p_booking_id: other,
      p_verification_id: passedId,
    });
    expect(confirm.error).not.toBeNull();
  });

  it('never auto-rejects a victim when a thief stored the reference with a failed check first', async () => {
    const ref = `THIEF-${run}`;
    const thief = await book(stranger);
    await verification(thief, 'mismatch', ref);
    const victim = await book(guestA);

    const conflict = await admin.rpc('slip_ref_conflict', {
      p_provider_ref: ref,
      p_except_booking_id: victim,
    });
    expect(conflict.data).toBe('other');

    const passedId = await verification(victim, 'passed', ref);
    const confirm = await admin.rpc('system_confirm_booking', {
      p_booking_id: victim,
      p_verification_id: passedId,
    });
    expect(confirm.error).not.toBeNull();
    const { data } = await admin
      .from('bookings')
      .select('status')
      .eq('id', victim)
      .single();
    expect(data?.status).toBe('pending_verification');
  });

  it('only counts a passed check in the browser pre-check', async () => {
    const ref = `PRE-${run}`;
    const bookingId = await book(guestA);
    await verification(bookingId, 'mismatch', ref);
    const { data } = await stranger.client.rpc('slip_ref_in_use', {
      p_trans_ref: ref,
    });
    expect(data).toBe(false);
  });

  it('lets only the first request claim the Slip Check, and a replacement resets the claim', async () => {
    const bookingId = await book(stranger);
    const first = await stranger.client.rpc('claim_slip_check', {
      p_booking_id: bookingId,
    });
    expect(typeof first.data).toBe('string');
    const second = await stranger.client.rpc('claim_slip_check', {
      p_booking_id: bookingId,
    });
    expect(second.data).toBeNull();

    const other = await guestB.client.rpc('claim_slip_check', {
      p_booking_id: bookingId,
    });
    expect(other.data).toBeNull();

    await verification(bookingId, 'mismatch', null);
    const replaced = await stranger.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: `${stranger.id}/new-${run}.jpg`,
    });
    expect(replaced.error).toBeNull();
    const again = await stranger.client.rpc('claim_slip_check', {
      p_booking_id: bookingId,
    });
    expect(typeof again.data).toBe('string');
    expect(again.data).not.toBe(first.data);
  });

  it('re-claims only when the claim is stale and no result exists, moving ownership', async () => {
    const claim = async (guest: TestUserContext, id: string) =>
      (await guest.client.rpc('claim_slip_check', { p_booking_id: id }))
        .data as string | null;
    const backdate = (id: string) =>
      admin
        .from('bookings')
        .update({
          slip_check_requested_at: new Date(
            Date.now() - 31 * 60_000,
          ).toISOString(),
        })
        .eq('id', id);
    const owns = async (id: string, job: string | null) =>
      (
        await admin.rpc('system_start_slip_check', {
          p_booking_id: id,
          p_job_id: job,
        })
      ).data;

    // Immediate re-claim fails
    const quiet = await book(guestB);
    const j1 = await claim(guestB, quiet);
    expect(j1).toEqual(expect.any(String));
    expect(await claim(guestB, quiet)).toBeNull();

    // Stale claim with no row succeeds and moves ownership to the new job
    await backdate(quiet);
    const j2 = await claim(guestB, quiet);
    expect(j2).toEqual(expect.any(String));
    expect(j2).not.toBe(j1);
    expect(await owns(quiet, j1)).toBe(false);
    expect(await owns(quiet, j2)).toBe(true);
    expect(await claim(guestB, quiet)).toBeNull();

    // Stale claim with a result row never succeeds
    const checked = await book(guestA);
    expect(await claim(guestA, checked)).toEqual(expect.any(String));
    await verification(checked, 'not_found', null);
    await backdate(checked);
    expect(await claim(guestA, checked)).toBeNull();
  });

  it('lets only the service role check job ownership, and a replacement resets it', async () => {
    const bookingId = await book(guestB);
    const start = (client: { rpc: typeof admin.rpc }, job: string | null) =>
      client.rpc('system_start_slip_check', {
        p_booking_id: bookingId,
        p_job_id: job,
      });

    expect((await start(guestB.client, 'j1')).error).not.toBeNull();
    expect((await start(host.client, 'j1')).error).not.toBeNull();

    expect((await start(admin, 'j1')).data).toBe(false);
    expect((await start(admin, null)).data).toBe(false);

    const job = (
      await guestB.client.rpc('claim_slip_check', { p_booking_id: bookingId })
    ).data as string;
    expect((await start(admin, job)).data).toBe(true);
    expect((await start(admin, job)).data).toBe(true);
    expect((await start(admin, 'other')).data).toBe(false);

    await verification(bookingId, 'mismatch', null);
    const replaced = await guestB.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: bookingId,
      p_new_path: `${guestB.id}/job-reset-${run}.jpg`,
    });
    expect(replaced.error).toBeNull();
    expect((await start(admin, job)).data).toBe(false);
  });
});
