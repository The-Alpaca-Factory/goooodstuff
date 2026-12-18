import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  PaymentVerifier,
  VerifyOutcome,
} from '../../worker/payments/verifier';
import { processSlipCheck } from '../../worker/slipCheck';
import type { Env } from '../../worker/types';
import {
  createListing,
  createSession,
  createStudio,
  futureIsoRange,
  uniqueSuffix,
} from './helpers/fixtures';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

const TABLE = 'booking_promptpay_targets';
const QR = 'https://example.com/qr.png';

describe('T19 (#387): a Booking keeps the PromptPay Target it was made against', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);

  let host: TestUserContext;
  let guest: TestUserContext;
  let adminUser: TestUserContext;
  let studioId = '';
  let sessionCount = 0;

  async function newListing(overrides: Record<string, unknown> = {}) {
    return (
      await createListing(host.client, studioId, {
        price: 500,
        max_group_size: 4,
        ...overrides,
      })
    ).id;
  }

  async function setListingTarget(
    listingId: string,
    target: { type: string; target: string } | null,
  ) {
    const { error } = await admin
      .from('listings')
      .update({
        promptpay_qr_url: QR,
        promptpay_target_type: target?.type ?? null,
        promptpay_target: target?.target ?? null,
      })
      .eq('id', listingId);
    expect(error).toBeNull();
  }

  // A Guest may hold one pending Booking per Session, so each Booking gets its own Session
  async function book(listingId: string): Promise<string> {
    sessionCount += 1;
    const sessionId = await createSession(host.client, listingId, {
      ...futureIsoRange(3 + sessionCount, 4),
      capacity: 4,
    });
    const { data, error } = await guest.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '081-000-0000',
      p_transfer_slip_path: `${guest.id}/slip-${uniqueSuffix()}.jpg`,
    });
    if (error || !data) throw new Error(`booking failed: ${error?.message}`);
    return data.id;
  }

  async function copyOf(bookingId: string) {
    const { data, error } = await admin
      .from(TABLE)
      .select('target_type, target')
      .eq('booking_id', bookingId)
      .maybeSingle();
    expect(error).toBeNull();
    return data;
  }

  beforeAll(async () => {
    adminUser = await registry.createUser({
      label: 't19-admin',
      isAdmin: true,
    });
    host = await registry.createUser({ label: 't19-host', displayName: 'T19' });
    guest = await registry.createUser({
      label: 't19-guest',
      displayName: 'Guest',
    });
    studioId = await createStudio(host, { approvedBy: adminUser });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('checks the slip against the original Target after the Host swaps the QR', async () => {
    const listingId = await newListing();
    await setListingTarget(listingId, { type: 'phone', target: '0811111111' });
    const bookingId = await book(listingId);
    await setListingTarget(listingId, { type: 'phone', target: '0822222222' });

    const { data: jobId, error: claimError } = await guest.client.rpc(
      'claim_slip_check',
      { p_booking_id: bookingId },
    );
    expect(claimError).toBeNull();

    const outcome: VerifyOutcome = {
      kind: 'result',
      result: {
        status: 'needs_host_review',
        reason: 'test',
        providerRef: null,
        amount: null,
        rawCode: null,
      },
    };
    const verifier: PaymentVerifier = {
      provider: 'slip2go',
      verify: vi.fn(async () => outcome),
    };
    await processSlipCheck(
      {
        id: 'm1',
        body: { bookingId, jobId: jobId as string },
        attempts: 1,
        ack: vi.fn(),
        retry: vi.fn(),
      },
      {
        admin,
        verifier,
        env: {} as Env,
        requeue: vi.fn(async () => {}),
      },
    );

    expect(verifier.verify).toHaveBeenCalledOnce();
    expect(vi.mocked(verifier.verify).mock.calls[0][0]).toMatchObject({
      id: bookingId,
      promptpayTargetType: 'phone',
      promptpayTarget: '0811111111',
    });
  });

  it('copies the Studio default Target when the Listing has no QR of its own', async () => {
    const { error } = await admin
      .from('studios')
      .update({
        default_promptpay_qr_url: QR,
        default_promptpay_target_type: 'national_id',
        default_promptpay_target: '1234567890123',
      })
      .eq('id', studioId);
    expect(error).toBeNull();
    const listingId = await newListing({ promptpay_qr_url: null });

    const bookingId = await book(listingId);

    expect(await copyOf(bookingId)).toEqual({
      target_type: 'national_id',
      target: '1234567890123',
    });
  });

  it('copies nothing when the QR has no readable Target', async () => {
    const listingId = await newListing();
    await setListingTarget(listingId, null);

    const bookingId = await book(listingId);

    expect(await copyOf(bookingId)).toBeNull();
  });

  it('lets no Guest or Host read the copy, and refuses every update', async () => {
    const listingId = await newListing();
    await setListingTarget(listingId, { type: 'phone', target: '0833333333' });
    const bookingId = await book(listingId);

    for (const user of [guest, host]) {
      const read = await user.client
        .from(TABLE)
        .select('target')
        .eq('booking_id', bookingId);
      expect(read.error?.code).toBe('42501');

      const update = await user.client
        .from(TABLE)
        .update({ target: '0899999999' })
        .eq('booking_id', bookingId);
      expect(update.error?.code).toBe('42501');
    }

    const adminUpdate = await admin
      .from(TABLE)
      .update({ target: '0899999999' })
      .eq('booking_id', bookingId);
    expect(adminUpdate.error?.code).toBe('42501');
    expect(await copyOf(bookingId)).toEqual({
      target_type: 'phone',
      target: '0833333333',
    });
  });

  it('backfills only Bookings that are Pending Verification', async () => {
    const listingId = await newListing();
    await setListingTarget(listingId, null);
    const [pending, confirmed, cancelled] = [
      await book(listingId),
      await book(listingId),
      await book(listingId),
    ];
    for (const [id, status] of [
      [confirmed, 'confirmed'],
      [cancelled, 'cancelled'],
    ]) {
      const { error } = await admin
        .from('bookings')
        .update({ status })
        .eq('id', id);
      expect(error).toBeNull();
    }
    await setListingTarget(listingId, { type: 'phone', target: '0844444444' });

    const { error } = await admin.rpc('backfill_booking_promptpay_targets');
    expect(error).toBeNull();

    expect(await copyOf(pending)).toEqual({
      target_type: 'phone',
      target: '0844444444',
    });
    expect(await copyOf(confirmed)).toBeNull();
    expect(await copyOf(cancelled)).toBeNull();
  });

  it('refuses the backfill to Guests and Hosts', async () => {
    for (const user of [guest, host]) {
      const { error } = await user.client.rpc(
        'backfill_booking_promptpay_targets',
      );
      expect(error).not.toBeNull();
    }
  });
});
