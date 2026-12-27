import { afterAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
} from './helpers/supabaseTestClients';
import { createBookableSession, futureIsoRange } from './helpers/fixtures';
import {
  createPaidBooking,
  TRANSFER_SLIPS_BUCKET,
  uploadTransferSlip,
} from '../../src/services/bookingsService';
import {
  computeBookingTotal,
  type SelectedPackageOption,
} from '../../src/utils/bookingTotal';
import type { PricingOption } from '../../shared/types';

const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const OPTIONS: PricingOption[] = [
  { id: 'solo', name: 'Solo', price: 900, seatsPerUnit: 1 },
  { id: 'buddy', name: 'Buddy Pack', price: 1600, seatsPerUnit: 2 },
];

interface ListingConfig {
  price: number;
  youth_price: number;
  youth_allowed: boolean;
  pricing_options?: PricingOption[];
}

describe('T18 (#360): Booking Total module matches create_paid_booking', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const studioIds: string[] = [];
  const slipPaths: string[] = [];

  afterAll(async () => {
    for (const studioId of studioIds) {
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }
    if (slipPaths.length > 0) {
      await adminClient.storage.from(TRANSFER_SLIPS_BUCKET).remove(slipPaths);
    }
    await registry.cleanupAll();
  });

  async function book(
    config: ListingConfig,
    seats: { adults: number; youths: number },
    selectedOptions?: SelectedPackageOption[],
  ) {
    const host = await registry.createUser({ label: 't18-host' });
    const admin = await registry.createUser({
      label: 't18-admin',
      isAdmin: true,
    });
    const { studioId, sessionId } = await createBookableSession({
      host,
      admin,
      listing: {
        ...config,
        promptpay_qr_url: 'https://example.com/t18-static-promptpay.png',
      },
      session: { ...futureIsoRange(3, 7, 2), capacity: 10 },
    });
    studioIds.push(studioId);

    const guest = await registry.createUser({ label: 't18-guest' });
    const upload = await uploadTransferSlip(
      guest.id,
      new Blob([TINY_PNG_BYTES], { type: 'image/png' }),
      'slip.png',
      guest.client,
    );
    if (upload.error || !upload.path) throw new Error(upload.error ?? 'upload');
    slipPaths.push(upload.path);

    return createPaidBooking(
      {
        sessionId,
        ...seats,
        guestName: 'Parity Guest',
        guestContact: '089-111-2233',
        transferSlipPath: upload.path,
        ...(selectedOptions ? { selectedOptions } : {}),
      },
      { client: guest.client, notifier: null },
    );
  }

  const paidConfig: ListingConfig = {
    price: 850,
    youth_price: 450,
    youth_allowed: true,
  };

  it.each([
    ['adults only', paidConfig, { adults: 3, youths: 0 }, undefined],
    ['adults and youth', paidConfig, { adults: 2, youths: 1 }, undefined],
    [
      'youth price stored but youth not allowed',
      { price: 850, youth_price: 450, youth_allowed: false },
      { adults: 2, youths: 0 },
      undefined,
    ],
    [
      'Package Options',
      {
        price: 900,
        youth_price: 0,
        youth_allowed: false,
        pricing_options: OPTIONS,
      },
      { adults: 0, youths: 0 },
      [
        { id: 'solo', quantity: 1 },
        { id: 'buddy', quantity: 2 },
      ],
    ],
    [
      'a 0 base price with a paid Package Option',
      {
        price: 0,
        youth_price: 0,
        youth_allowed: false,
        pricing_options: OPTIONS,
      },
      { adults: 0, youths: 0 },
      [{ id: 'buddy', quantity: 1 }],
    ],
  ])('same total for %s', async (_name, config, seats, selectedOptions) => {
    const res = await book(config, seats, selectedOptions);
    expect(res.error).toBeNull();

    const expected = computeBookingTotal({
      listing: {
        price: config.price,
        youthPrice: config.youth_price,
        youthAllowed: config.youth_allowed,
        pricingOptions: config.pricing_options,
      },
      session: null,
      ...seats,
      selectedOptions,
    });
    expect(expected.total).toBeGreaterThan(0);
    expect(res.booking?.total).toBe(expected.total);
    expect(res.booking?.seat_count).toBe(expected.seats);
  });

  it('the server and the module both refuse Youth Seats when youth is not allowed', async () => {
    const config = { price: 850, youth_price: 450, youth_allowed: false };
    const res = await book(config, { adults: 1, youths: 1 });
    expect(res.booking).toBeNull();
    expect(res.error).toMatch(/youth/i);
    expect(
      computeBookingTotal({
        listing: {
          price: config.price,
          youthPrice: config.youth_price,
          youthAllowed: config.youth_allowed,
        },
        session: null,
        adults: 1,
        youths: 1,
      }).youthNotAllowed,
    ).toBe(true);
  });

  it.each([
    ['a Free Listing', { price: 0, youth_price: 0, youth_allowed: false }],
    [
      'a Free Listing that allows Youth Seats',
      { price: 0, youth_price: 300, youth_allowed: true },
    ],
  ])('refuses %s with a clear error', async (_name, config) => {
    const res = await book(config, { adults: 1, youths: 1 });
    expect(res.booking).toBeNull();
    expect(res.error).toMatch(/free listings do not use promptpay/i);
    const free = computeBookingTotal({
      listing: {
        price: config.price,
        youthPrice: config.youth_price,
        youthAllowed: config.youth_allowed,
      },
      session: null,
      adults: 1,
      youths: 1,
    });
    expect(free).toMatchObject({ isFreeListing: true, total: 0 });
  });
});
