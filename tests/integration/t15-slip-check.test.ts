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
  uniqueSuffix,
} from './helpers/fixtures';

describe('T15 (#320): Slip Check table, system RPCs and slip replacement', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let guestA: TestUserContext;
  let guestB: TestUserContext;
  let stranger: TestUserContext;
  let adminUser: TestUserContext;
  let studioId = '';
  let listingId = '';
  let sessionCount = 0;
  const studioIds: string[] = [];

  // A bank reference may be passed only once, so every test needs its own
  const newRef = (prefix: string) => `${prefix}-${uniqueSuffix()}`;

  // A Guest may hold one pending Booking per Session, so each Booking gets its own Session
  async function newSession(): Promise<string> {
    sessionCount += 1;
    return createSession(host.client, listingId, {
      ...futureIsoRange(3 + sessionCount, 4),
      capacity: 4,
    });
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
      p_transfer_slip_path: `${guest.id}/slip-${uniqueSuffix()}.jpg`,
    });
    if (error || !data) throw new Error(`booking failed: ${error?.message}`);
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

  async function cancel(bookingId: string) {
    await admin
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('id', bookingId);
  }

  async function claim(guest: TestUserContext, id: string) {
    return (await guest.client.rpc('claim_slip_check', { p_booking_id: id }))
      .data as string | null;
  }

  async function replaceSlip(guest: TestUserContext, id: string, path: string) {
    return guest.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: id,
      p_new_path: path,
    });
  }

  beforeAll(async () => {
    adminUser = await registry.createUser({
      label: 't15-admin',
      isAdmin: true,
    });
  });

  beforeEach(async () => {
    sessionCount = 0;
    [host, guestA, guestB, stranger] = await Promise.all([
      registry.createUser({ label: 't15-host', displayName: 'T15 Host' }),
      registry.createUser({ label: 't15-guest-a', displayName: 'Guest A' }),
      registry.createUser({ label: 't15-guest-b', displayName: 'Guest B' }),
      registry.createUser({ label: 't15-stranger', displayName: 'Stranger' }),
    ]);
    studioId = await createStudio(host, { approvedBy: adminUser });
    studioIds.push(studioId);
    listingId = (
      await createListing(host.client, studioId, {
        price: 500,
        max_group_size: 4,
        promptpay_qr_url: 'https://example.com/qr.png',
        promptpay_id: '0812345678',
      })
    ).id;
  });

  afterAll(async () => {
    for (const id of studioIds) {
      await admin.from('bookings').delete().eq('studio_id', id);
    }
    await registry.cleanupAll();
  });

  describe('payment_verifications access', () => {
    it('lets only the Guest and the Studio owner read verification rows', async () => {
      const bookingId = await book(guestA);
      await verification(bookingId, 'mismatch', newRef('READ'));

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
    });

    it('lets no client write verification rows', async () => {
      const bookingId = await book(guestA);
      await verification(bookingId, 'mismatch', newRef('READ'));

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
  });

  describe('system RPCs', () => {
    async function passedBooking() {
      const bookingId = await book(guestB);
      const verificationId = await verification(
        bookingId,
        'passed',
        newRef('SYS'),
      );
      return { bookingId, verificationId };
    }

    it('refuses system RPCs to Guests and Hosts and leaves the booking untouched', async () => {
      const { bookingId, verificationId } = await passedBooking();
      const providerRef = (
        await admin
          .from('payment_verifications')
          .select('provider_ref')
          .eq('id', verificationId)
          .single()
      ).data!.provider_ref;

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
          p_provider_ref: providerRef,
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
    });

    it('lets the service role confirm a booking with a passed verification', async () => {
      const { bookingId, verificationId } = await passedBooking();

      const confirmed = await admin.rpc('system_confirm_booking', {
        p_booking_id: bookingId,
        p_verification_id: verificationId,
      });
      expect(confirmed.error).toBeNull();
      expect(confirmed.data.status).toBe('confirmed');
      expect(confirmed.data.ticket_code).toBeTruthy();
    });

    it('refuses to confirm the same booking twice', async () => {
      const { bookingId, verificationId } = await passedBooking();
      const confirmed = await admin.rpc('system_confirm_booking', {
        p_booking_id: bookingId,
        p_verification_id: verificationId,
      });
      expect(confirmed.error).toBeNull();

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
    });
  });

  describe('slip_ref_in_use', () => {
    it('returns true for a bank reference with a passed check', async () => {
      const ref = newRef('INUSE');
      await verification(await book(guestA), 'passed', ref);

      const inUse = await stranger.client.rpc('slip_ref_in_use', {
        p_trans_ref: ref,
      });
      expect(inUse.data).toBe(true);
    });

    it('returns false for an unknown bank reference', async () => {
      const free = await stranger.client.rpc('slip_ref_in_use', {
        p_trans_ref: newRef('FREE'),
      });
      expect(free.data).toBe(false);
    });

    it('returns false once the Booking that used the reference is cancelled', async () => {
      const ref = newRef('INUSE');
      const bookingId = await book(guestA);
      await verification(bookingId, 'passed', ref);
      await cancel(bookingId);

      const afterCancel = await stranger.client.rpc('slip_ref_in_use', {
        p_trans_ref: ref,
      });
      expect(afterCancel.data).toBe(false);
    });

    it('only counts a passed check in the browser pre-check', async () => {
      const ref = newRef('PRE');
      const bookingId = await book(guestA);
      await verification(bookingId, 'mismatch', ref);
      const { data } = await stranger.client.rpc('slip_ref_in_use', {
        p_trans_ref: ref,
      });
      expect(data).toBe(false);
    });
  });

  describe('duplicate slips', () => {
    async function duplicateReject() {
      const sessionId = await newSession();
      const before = await sessionSeats(sessionId);
      const bookingId = await book(guestB, 2, sessionId);
      const held = await sessionSeats(sessionId);
      const verificationId = await verification(
        bookingId,
        'duplicate',
        newRef('DUP'),
      );
      const rejected = await admin.rpc('system_reject_duplicate_slip', {
        p_booking_id: bookingId,
        p_verification_id: verificationId,
      });
      return { sessionId, before, held, rejected };
    }

    it('auto-rejects a duplicate slip with the duplicate reason', async () => {
      const { rejected } = await duplicateReject();
      expect(rejected.error).toBeNull();
      expect(rejected.data.status).toBe('rejected');
      expect(rejected.data.rejection_reason).toBe(
        'This Transfer Slip was already used for another booking',
      );
    });

    it('releases the seats of an auto-rejected duplicate like a Host rejection', async () => {
      const { sessionId, before, held } = await duplicateReject();
      expect(held.booked_seats).toBe(before.booked_seats + 2);
      expect((await sessionSeats(sessionId)).booked_seats).toBe(
        before.booked_seats,
      );
    });

    it('allows one passed row per bank reference', async () => {
      const first = await book(guestA);
      const second = await book(guestB);
      const ref = newRef('ONCE');
      await verification(first, 'passed', ref);
      const { error } = await admin.from('payment_verifications').insert({
        booking_id: second,
        provider: 'slip2go',
        status: 'passed',
        provider_ref: ref,
      });
      expect(error?.code).toBe('23505');
    });
  });

  describe('guest_replace_transfer_slip', () => {
    it('refuses a replacement before any check has failed', async () => {
      const bookingId = await book(guestA);
      const early = await replaceSlip(
        guestA,
        bookingId,
        `${guestA.id}/replacement-${uniqueSuffix()}.jpg`,
      );
      expect(early.error).not.toBeNull();
    });

    it('refuses a path in another Guest folder', async () => {
      const bookingId = await book(guestA);
      await verification(bookingId, 'mismatch', null);
      const foreign = await replaceSlip(
        guestA,
        bookingId,
        `${guestB.id}/stolen.jpg`,
      );
      expect(foreign.error).not.toBeNull();
    });

    it('refuses a replacement from a Guest who does not own the booking', async () => {
      const bookingId = await book(guestA);
      await verification(bookingId, 'mismatch', null);
      const notOwner = await replaceSlip(
        guestB,
        bookingId,
        `${guestB.id}/mine.jpg`,
      );
      expect(notOwner.error).not.toBeNull();
    });

    it('lets the Guest replace the slip after a failed check', async () => {
      const bookingId = await book(guestA);
      await verification(bookingId, 'mismatch', null);
      const newPath = `${guestA.id}/replacement-${uniqueSuffix()}.jpg`;

      const replaced = await replaceSlip(guestA, bookingId, newPath);
      expect(replaced.error).toBeNull();
      expect(replaced.data.transfer_slip_path).toBe(newPath);
      expect(replaced.data.status).toBe('pending_verification');
      expect(replaced.data.slip_replaced_at).toBeTruthy();
    });

    it('refuses a second replacement', async () => {
      const bookingId = await book(guestA);
      await verification(bookingId, 'mismatch', null);
      const first = await replaceSlip(
        guestA,
        bookingId,
        `${guestA.id}/replacement-${uniqueSuffix()}.jpg`,
      );
      expect(first.error).toBeNull();

      const second = await replaceSlip(
        guestA,
        bookingId,
        `${guestA.id}/again-${uniqueSuffix()}.jpg`,
      );
      expect(second.error).not.toBeNull();
    });

    it('refuses a replacement after a passed or unchecked result', async () => {
      const bookingId = await book(stranger);
      await verification(bookingId, 'unchecked', null);
      const result = await replaceSlip(
        stranger,
        bookingId,
        `${stranger.id}/x.jpg`,
      );
      expect(result.error).not.toBeNull();
    });
  });

  describe('slip path tricks', () => {
    const tricks = (uid: string, other: string) => [
      `${uid}/../${other}/slip.jpg`,
      `${uid}//slip.jpg`,
      `${uid}/sub/slip.jpg`,
      `${uid}/%2e%2e/slip.jpg`,
      `${uid}/.hidden.jpg`,
    ];

    it('rejects path tricks in create_paid_booking', async () => {
      const sessionId = await newSession();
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
    });

    it('rejects path tricks in guest_replace_transfer_slip', async () => {
      const bookingId = await book(guestB);
      await verification(bookingId, 'mismatch', null);
      for (const path of tricks(guestB.id, guestA.id)) {
        const replaced = await replaceSlip(guestB, bookingId, path);
        expect(replaced.error, path).not.toBeNull();
      }
    });
  });

  describe('slip_ref_conflict', () => {
    async function twoBookingsOneRef() {
      const ref = newRef('CONF');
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
      return { first, second, status };
    }

    it('reports an active conflict while the other Booking holds the reference', async () => {
      const { second, status } = await twoBookingsOneRef();
      expect(await status(second)).toBe('active');
    });

    // Reuse after a cancellation is no longer an auto-reject, but it is never auto-confirmed
    it('reports other once the Booking that held the reference is cancelled', async () => {
      const { first, second, status } = await twoBookingsOneRef();
      await cancel(first);
      expect(await status(second)).toBe('other');
    });

    it('reports none for the cancelled Booking itself', async () => {
      const { first, status } = await twoBookingsOneRef();
      await cancel(first);
      expect(await status(first)).toBe('none');
    });

    describe('untrusted hint', () => {
      async function hintedBooking() {
        const ref = newRef('HINT');
        const { data: hinted, error } = await guestA.client.rpc(
          'create_paid_booking',
          {
            p_session_id: await newSession(),
            p_adults: 1,
            p_youths: 0,
            p_guest_name: 'Guest',
            p_guest_contact: '081-000-0000',
            p_transfer_slip_path: `${guestA.id}/hinted-${uniqueSuffix()}.jpg`,
            p_transfer_slip_ref_hint: ref,
          },
        );
        expect(error).toBeNull();
        return { ref, hinted };
      }

      it('stores the slip reference hint on the booking', async () => {
        const { ref, hinted } = await hintedBooking();
        expect(hinted.transfer_slip_ref_hint).toBe(ref);
      });

      it('matches a hand-approved slip through the untrusted hint', async () => {
        const { ref } = await hintedBooking();
        const other = await book(guestB);
        const conflict = await admin.rpc('slip_ref_conflict', {
          p_provider_ref: ref,
          p_except_booking_id: other,
        });
        expect(conflict.data).toBe('hint');
      });

      it('blocks system confirm of a booking whose reference matches a hint', async () => {
        const { ref } = await hintedBooking();
        const other = await book(guestB);
        const passedId = await verification(other, 'passed', ref);
        const confirm = await admin.rpc('system_confirm_booking', {
          p_booking_id: other,
          p_verification_id: passedId,
        });
        expect(confirm.error).not.toBeNull();
      });
    });

    describe('thief storing the reference first', () => {
      async function thiefThenVictim() {
        const ref = newRef('THIEF');
        const thief = await book(stranger);
        await verification(thief, 'mismatch', ref);
        const victim = await book(guestA);
        return { ref, victim };
      }

      it('reports other, not a duplicate, for the victim', async () => {
        const { ref, victim } = await thiefThenVictim();
        const conflict = await admin.rpc('slip_ref_conflict', {
          p_provider_ref: ref,
          p_except_booking_id: victim,
        });
        expect(conflict.data).toBe('other');
      });

      it('never auto-confirms the victim', async () => {
        const { ref, victim } = await thiefThenVictim();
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
    });
  });

  describe('claim_slip_check', () => {
    it('lets only the first request claim the Slip Check', async () => {
      const bookingId = await book(stranger);
      const first = await stranger.client.rpc('claim_slip_check', {
        p_booking_id: bookingId,
      });
      expect(typeof first.data).toBe('string');
      const second = await stranger.client.rpc('claim_slip_check', {
        p_booking_id: bookingId,
      });
      expect(second.data).toBeNull();
    });

    it('refuses a claim from another Guest', async () => {
      const bookingId = await book(stranger);
      const other = await guestB.client.rpc('claim_slip_check', {
        p_booking_id: bookingId,
      });
      expect(other.data).toBeNull();
    });

    it('resets the claim when the slip is replaced', async () => {
      const bookingId = await book(stranger);
      const first = await stranger.client.rpc('claim_slip_check', {
        p_booking_id: bookingId,
      });
      expect(typeof first.data).toBe('string');

      await verification(bookingId, 'mismatch', null);
      const replaced = await replaceSlip(
        stranger,
        bookingId,
        `${stranger.id}/new-${uniqueSuffix()}.jpg`,
      );
      expect(replaced.error).toBeNull();
      const again = await stranger.client.rpc('claim_slip_check', {
        p_booking_id: bookingId,
      });
      expect(typeof again.data).toBe('string');
      expect(again.data).not.toBe(first.data);
    });

    describe('stale claims', () => {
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

      it('refuses an immediate re-claim', async () => {
        const quiet = await book(guestB);
        expect(await claim(guestB, quiet)).toEqual(expect.any(String));
        expect(await claim(guestB, quiet)).toBeNull();
      });

      it('lets a stale claim with no result move ownership to the new job', async () => {
        const quiet = await book(guestB);
        const j1 = await claim(guestB, quiet);
        expect(j1).toEqual(expect.any(String));

        await backdate(quiet);
        const j2 = await claim(guestB, quiet);
        expect(j2).toEqual(expect.any(String));
        expect(j2).not.toBe(j1);
        expect(await owns(quiet, j1)).toBe(false);
        expect(await owns(quiet, j2)).toBe(true);
        expect(await claim(guestB, quiet)).toBeNull();
      });

      it('never re-claims a stale claim that has a result row', async () => {
        const checked = await book(guestA);
        expect(await claim(guestA, checked)).toEqual(expect.any(String));
        await verification(checked, 'not_found', null);
        await backdate(checked);
        expect(await claim(guestA, checked)).toBeNull();
      });
    });
  });

  describe('system_start_slip_check', () => {
    const start = (
      client: { rpc: typeof admin.rpc },
      bookingId: string,
      job: string | null,
    ) =>
      client.rpc('system_start_slip_check', {
        p_booking_id: bookingId,
        p_job_id: job,
      });

    it('refuses Guests and Hosts', async () => {
      const bookingId = await book(guestB);
      expect(
        (await start(guestB.client, bookingId, 'j1')).error,
      ).not.toBeNull();
      expect((await start(host.client, bookingId, 'j1')).error).not.toBeNull();
    });

    it('lets the service role check ownership and reports false for an unclaimed booking', async () => {
      const bookingId = await book(guestB);
      expect((await start(admin, bookingId, 'j1')).data).toBe(false);
      expect((await start(admin, bookingId, null)).data).toBe(false);
    });

    it('reports true only for the job that owns the claim', async () => {
      const bookingId = await book(guestB);
      const job = await claim(guestB, bookingId);
      expect((await start(admin, bookingId, job)).data).toBe(true);
      expect((await start(admin, bookingId, job)).data).toBe(true);
      expect((await start(admin, bookingId, 'other')).data).toBe(false);
    });

    it('resets job ownership when the slip is replaced', async () => {
      const bookingId = await book(guestB);
      const job = await claim(guestB, bookingId);

      await verification(bookingId, 'mismatch', null);
      const replaced = await replaceSlip(
        guestB,
        bookingId,
        `${guestB.id}/job-reset-${uniqueSuffix()}.jpg`,
      );
      expect(replaced.error).toBeNull();
      expect((await start(admin, bookingId, job)).data).toBe(false);
    });
  });
});
