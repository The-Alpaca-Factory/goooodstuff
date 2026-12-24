import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PaymentVerifier } from '../../worker/payments/verifier';
import { fetchListingBookingsForHost } from '../../src/services/hostGuestsService';
import { deriveGuestStatus } from '../../src/utils/guestStatus';
import { processSlipCheck } from '../../worker/slipCheck';
import type { Env } from '../../worker/types';
import {
  createListing,
  createSession,
  createStudio,
  futureIsoRange,
  uniqueSuffix,
} from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

const TABLE = 'listing_promptpay_qrs';
const OLD = { type: 'phone', target: '0811111111' };
const NEW = { type: 'phone', target: '0822222222' };
const PREVIOUS = 'Paid to your previous QR';

describe('T23 (#609): Static PromptPay QR history', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let otherHost: TestUserContext;
  let guest: TestUserContext;
  let slipGuest: TestUserContext;
  let adminUser: TestUserContext;
  let studioId = '';
  const studioIds: string[] = [];
  let sessionCount = 0;

  const qrUrl = () => `https://example.com/qr-${uniqueSuffix()}.png`;

  async function setQr(
    listingId: string,
    url: string | null,
    target: { type: string; target: string } | null,
  ) {
    const { error } = await host.client
      .from('listings')
      .update({
        promptpay_qr_url: url,
        promptpay_target_type: target?.type ?? null,
        promptpay_target: target?.target ?? null,
      })
      .eq('id', listingId);
    expect(error).toBeNull();
  }

  async function newListing(target: typeof OLD | null = OLD) {
    const { id } = await createListing(host.client, studioId, {
      price: 500,
      max_group_size: 4,
      promptpay_qr_url: null,
      status: 'paused',
    });
    await setQr(id, qrUrl(), target);
    const { error } = await host.client
      .from('listings')
      .update({ status: 'published' })
      .eq('id', id);
    expect(error).toBeNull();
    return id;
  }

  // A default QR reaches every Listing of its Studio, so a test that sets one gets its own Studio: a failed test then leaves nothing for the others
  async function newOwnStudio() {
    const owner = await registry.createUser({
      label: 't23-default',
      displayName: 'T23 default',
    });
    const id = await createStudio(owner, { approvedBy: adminUser });
    studioIds.push(id);
    return { owner, studioId: id };
  }

  async function currentQrId(listingId: string): Promise<string> {
    const { data, error } = await admin
      .from('listings')
      .select('promptpay_qr_id:listing_promptpay_qr_id')
      .eq('id', listingId)
      .single();
    expect(error).toBeNull();
    return (data as { promptpay_qr_id: string }).promptpay_qr_id;
  }

  async function historyOf(listingId: string) {
    const { data, error } = await admin
      .from(TABLE)
      .select('id, target')
      .eq('listing_id', listingId)
      .order('created_at');
    expect(error).toBeNull();
    return data ?? [];
  }

  async function newSession(listingId: string, owner = host) {
    sessionCount += 1;
    return createSession(owner.client, listingId, {
      ...futureIsoRange(3 + sessionCount, 4),
      capacity: 4,
    });
  }

  async function tryBook(
    sessionId: string,
    qrId?: string,
    as: TestUserContext = guest,
  ) {
    return as.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '081-000-0000',
      p_transfer_slip_path: `${as.id}/slip-${uniqueSuffix()}.jpg`,
      ...(qrId ? { p_promptpay_qr_id: qrId } : {}),
    });
  }

  async function book(
    listingId: string,
    qrId?: string,
    as: TestUserContext = guest,
    owner: TestUserContext = host,
  ) {
    const { data, error } = await tryBook(
      await newSession(listingId, owner),
      qrId,
      as,
    );
    if (error || !data) throw new Error(`booking failed: ${error?.message}`);
    return data as { id: string; paid_to_previous_qr: boolean };
  }

  async function targetOf(bookingId: string) {
    const { data } = await admin
      .from('booking_promptpay_targets')
      .select('target')
      .eq('booking_id', bookingId)
      .maybeSingle();
    return data?.target ?? null;
  }

  async function bookingOf(bookingId: string) {
    const { data } = await admin
      .from('bookings')
      .select('status, paid_to_previous_qr')
      .eq('id', bookingId)
      .single();
    return data;
  }

  async function latestCheck(bookingId: string) {
    const { data } = await admin
      .from('payment_verifications')
      .select('id, status, reason')
      .eq('booking_id', bookingId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return data;
  }

  async function slipCheck(
    bookingId: string,
    status: 'passed' | 'mismatch',
    providerRef: string,
    as: TestUserContext = slipGuest,
  ) {
    const { data: jobId } = await as.client.rpc('claim_slip_check', {
      p_booking_id: bookingId,
    });
    const verifier: PaymentVerifier = {
      provider: 'slip2go',
      verify: vi.fn(async () => ({
        kind: 'result' as const,
        result: {
          status,
          reason: status === 'passed' ? 'Verified by bank' : 'Wrong amount',
          providerRef,
          amount: 500,
          rawCode: status === 'passed' ? '200000' : '200402',
        },
      })),
    };
    await processSlipCheck(
      {
        id: `m-${bookingId}`,
        body: { bookingId, jobId: jobId as string },
        attempts: 1,
        ack: vi.fn(),
        retry: vi.fn(),
      },
      { admin, verifier, env: {} as Env, requeue: vi.fn(async () => {}) },
    );
  }

  beforeAll(async () => {
    adminUser = await registry.createUser({
      label: 't23-admin',
      isAdmin: true,
    });
    [host, otherHost, guest, slipGuest] = await Promise.all([
      registry.createUser({ label: 't23-host', displayName: 'T23' }),
      registry.createUser({ label: 't23-other', displayName: 'Other' }),
      registry.createUser({ label: 't23-guest', displayName: 'Guest' }),
      registry.createUser({ label: 't23-slip', displayName: 'Slip' }),
    ]);
    studioId = await createStudio(host, { approvedBy: adminUser });
    studioIds.push(studioId);
    await createStudio(otherHost, { approvedBy: adminUser });
  });

  afterAll(async () => {
    await admin.from('bookings').delete().in('studio_id', studioIds);
    await registry.cleanupAll();
  });

  it('adds an entry for a new QR or Target, not for an account name, and reuses one on revert', async () => {
    const listingId = await newListing();
    const first = await currentQrId(listingId);
    expect(await historyOf(listingId)).toHaveLength(1);

    const { error } = await host.client
      .from('listings')
      .update({ promptpay_account_name: 'New name' })
      .eq('id', listingId);
    expect(error).toBeNull();
    expect(await historyOf(listingId)).toHaveLength(1);
    expect(await currentQrId(listingId)).toBe(first);

    const { data: listing } = await admin
      .from('listings')
      .select('promptpay_qr_url')
      .eq('id', listingId)
      .single();
    await setQr(listingId, listing!.promptpay_qr_url, NEW);
    expect(await historyOf(listingId)).toHaveLength(2);
    expect(await currentQrId(listingId)).not.toBe(first);

    await setQr(listingId, listing!.promptpay_qr_url, OLD);
    expect(await historyOf(listingId)).toHaveLength(2);
    expect(await currentQrId(listingId)).toBe(first);
  });

  it('follows the Studio default fallback, also after it is cleared', async () => {
    const { owner, studioId: ownStudioId } = await newOwnStudio();
    const setDefault = async (url: string | null, target: string | null) => {
      const { error } = await owner.client
        .from('studios')
        .update({
          default_promptpay_qr_url: url,
          default_promptpay_target_type: target ? 'phone' : null,
          default_promptpay_target: target,
        })
        .eq('id', ownStudioId);
      expect(error).toBeNull();
    };
    await setDefault(qrUrl(), OLD.target);
    const { id: listingId } = await createListing(owner.client, ownStudioId, {
      price: 500,
      max_group_size: 4,
      promptpay_qr_url: null,
    });
    const first = await currentQrId(listingId);

    await setDefault(qrUrl(), NEW.target);
    expect(await historyOf(listingId)).toHaveLength(2);
    const swapped = await book(listingId, first, guest, owner);
    expect(swapped.paid_to_previous_qr).toBe(true);
    expect(await targetOf(swapped.id)).toBe(OLD.target);

    await setDefault(null, null);
    const cleared = await book(listingId, first, guest, owner);
    expect(cleared.paid_to_previous_qr).toBe(true);
  });

  it('books a previous QR with its Target', async () => {
    const listingId = await newListing();
    const shown = await currentQrId(listingId);
    await setQr(listingId, qrUrl(), NEW);

    const booking = await book(listingId, shown);

    expect(booking.paid_to_previous_qr).toBe(true);
    expect(await targetOf(booking.id)).toBe(OLD.target);
  });

  it('tells the Host about a previous QR with no Target and no check result', async () => {
    const listingId = await newListing(null);
    const shown = await currentQrId(listingId);
    await setQr(listingId, qrUrl(), NEW);
    const { id } = await book(listingId, shown);
    expect(await targetOf(id)).toBeNull();

    const { bookings, error } = await fetchListingBookingsForHost(listingId, {
      client: host.client,
    });

    expect(error).toBeNull();
    const row = bookings.find((b) => b.id === id)!;
    expect(row.slipCheck).toBeNull();
    expect(deriveGuestStatus(row).slipBadge?.label).toBe(PREVIOUS);
  });

  it('treats no ID and the current ID as before, and a later swap marks nothing', async () => {
    const listingId = await newListing();
    const withoutId = await book(listingId);
    const withId = await book(listingId, await currentQrId(listingId));
    await setQr(listingId, qrUrl(), NEW);

    for (const booking of [withoutId, withId]) {
      expect((await bookingOf(booking.id))?.paid_to_previous_qr).toBe(false);
      expect(await targetOf(booking.id)).toBe(OLD.target);
    }
  });

  it('refuses another Listing’s ID and holds no Seats', async () => {
    const listingId = await newListing();
    const foreign = await currentQrId(await newListing(NEW));
    const sessionId = await newSession(listingId);

    const { error } = await tryBook(sessionId, foreign);

    expect(error?.message).toMatch(/does not belong to this listing/);
    const { data } = await admin
      .from('sessions')
      .select('booked_seats')
      .eq('id', sessionId)
      .single();
    expect(data?.booked_seats).toBe(0);
  });

  // Books the old QR while the swap is written but not committed
  async function bookDuringSwap(
    listingId: string,
    swapSql: string,
    owner = host,
  ) {
    const shown = await currentQrId(listingId);
    const sessionId = await newSession(listingId, owner);
    const swap = await openTransaction(swapSql);
    try {
      let settled = false;
      const booking = tryBook(sessionId, shown).finally(() => {
        settled = true;
      });
      await vi.waitFor(
        async () => {
          expect(settled || (await swap.isBlockingSomeone())).toBe(true);
        },
        { timeout: 10_000, interval: 100 },
      );
      // Without the row lock the Booking finishes here, on the QR that is being replaced
      expect(settled).toBe(false);
      await swap.commit();
      const { data, error } = await booking;
      expect(error).toBeNull();
      return data as { id: string; paid_to_previous_qr: boolean };
    } finally {
      await swap.commit();
    }
  }

  it('makes a Booking wait for a Listing QR swap in progress', async () => {
    const listingId = await newListing();

    const booking = await bookDuringSwap(
      listingId,
      `update public.listings set promptpay_qr_url = '${qrUrl()}', promptpay_target = '${NEW.target}' where id = '${listingId}'`,
    );

    expect(booking.paid_to_previous_qr).toBe(true);
    expect(await targetOf(booking.id)).toBe(OLD.target);
  });

  it('makes a Booking wait for a Studio default QR swap in progress', async () => {
    const { owner, studioId: ownStudioId } = await newOwnStudio();
    const { error } = await owner.client
      .from('studios')
      .update({
        default_promptpay_qr_url: qrUrl(),
        default_promptpay_target_type: OLD.type,
        default_promptpay_target: OLD.target,
      })
      .eq('id', ownStudioId);
    expect(error).toBeNull();
    const { id: listingId } = await createListing(owner.client, ownStudioId, {
      price: 500,
      max_group_size: 4,
      promptpay_qr_url: null,
    });

    const booking = await bookDuringSwap(
      listingId,
      `update public.studios set default_promptpay_qr_url = '${qrUrl()}', default_promptpay_target = '${NEW.target}' where id = '${ownStudioId}'`,
      owner,
    );

    expect(booking.paid_to_previous_qr).toBe(true);
    expect(await targetOf(booking.id)).toBe(OLD.target);
  });

  it('keeps the history private', async () => {
    const listingId = await newListing();
    for (const client of [
      createAnonClient(),
      guest.client,
      otherHost.client,
      host.client,
    ]) {
      const { data, error } = await client
        .from(TABLE)
        .select('*')
        .eq('listing_id', listingId);
      expect(error).not.toBeNull();
      expect(data).toBeNull();
      const rpc = await client.rpc('record_listing_promptpay_qr', {
        p_listing_id: listingId,
      });
      expect(rpc.error).not.toBeNull();
    }
  });

  it('never auto-confirms a previous-QR Booking, also after a slip replacement', async () => {
    const listingId = await newListing();
    const shown = await currentQrId(listingId);
    await setQr(listingId, qrUrl(), NEW);
    const { id } = await book(listingId, shown, slipGuest);

    await slipCheck(id, 'mismatch', `T23-A-${uniqueSuffix()}`);
    expect((await latestCheck(id))?.status).toBe('mismatch');
    const replaced = await slipGuest.client.rpc('guest_replace_transfer_slip', {
      p_booking_id: id,
      p_new_path: `${slipGuest.id}/slip-${uniqueSuffix()}.jpg`,
    });
    expect(replaced.error).toBeNull();
    const ref = `T23-B-${uniqueSuffix()}`;
    await slipCheck(id, 'passed', ref);

    const check = await latestCheck(id);
    expect(check).toMatchObject({ status: 'passed', reason: PREVIOUS });
    expect((await bookingOf(id))?.status).toBe('pending_verification');
    const forced = await admin.rpc('system_confirm_booking', {
      p_booking_id: id,
      p_verification_id: check!.id,
    });
    expect(forced.error?.message).toMatch(/previous QR/);

    // The same bank transaction on another Booking is still rejected
    const reuse = await book(listingId, undefined, slipGuest);
    await slipCheck(reuse.id, 'passed', ref);
    expect((await bookingOf(reuse.id))?.status).toBe('rejected');

    const approved = await host.client.rpc('host_approve_booking', {
      p_booking_id: id,
    });
    expect(approved.error).toBeNull();
    expect((await bookingOf(id))?.status).toBe('confirmed');
  });

  it('rejects a previous-QR Booking whose slip is already used', async () => {
    const listingId = await newListing();
    const shown = await currentQrId(listingId);
    const ref = `T23-C-${uniqueSuffix()}`;
    const first = await book(listingId, undefined, slipGuest);
    await slipCheck(first.id, 'passed', ref);
    expect((await bookingOf(first.id))?.status).toBe('confirmed');
    await setQr(listingId, qrUrl(), NEW);
    const second = await book(listingId, shown, slipGuest);

    await slipCheck(second.id, 'passed', ref);

    expect((await bookingOf(second.id))?.status).toBe('rejected');
  });
});
