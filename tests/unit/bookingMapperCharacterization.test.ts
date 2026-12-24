import { describe, expect, it } from 'vitest';
import {
  mapDbBookingToLiveBooking,
  mapDbStatusToTabStatus,
  type DbBookingRow,
  type DbBookingStatus,
} from '../../src/services/bookingsService';
import {
  formatBookingPaymentLabel,
  getBookingStatusDisplay,
  isLiveBooking,
} from '../../src/services/bookingDisplay';
import { makeBooking } from './fixtures';

const ROW: DbBookingRow = {
  id: 'b1',
  ticket_code: 'T-1',
  session_id: 'ss1',
  listing_id: 'l1',
  studio_id: 's1',
  guest_user_id: 'g1',
  guest_name: 'Nok',
  guest_contact: '0812345678',
  guest_note: 'Allergic',
  adults: 2,
  youths: 1,
  seat_count: 3,
  unit_price_snapshot: 500,
  youth_price_snapshot: 250,
  subtotal: 1250,
  total: 1250,
  selected_options: null,
  cancellation_policy_snapshot: 'free_24h',
  payment_method: 'promptpay',
  transfer_slip_path: 'u/slip.jpg',
  slip_replaced_at: '2026-12-02T00:00:00Z',
  payment_verifications: [
    {
      status: 'passed',
      reason: null,
      provider_ref: 'ref',
      amount: '1250',
      created_at: '2026-12-01T00:00:00Z',
    },
  ],
  rejection_reason: null,
  is_walk_in: false,
  status: 'confirmed',
  checked_in_at: null,
  cancelled_at: null,
  refunded_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  session: {
    id: 'ss1',
    starts_at: '2026-12-20T03:00:00.000Z',
    ends_at: '2026-12-20T05:30:00.000Z',
    capacity: 6,
    booked_seats: 3,
    status: 'open',
  },
  listing: {
    id: 'l1',
    slug: 'pottery',
    title: ' Pottery ',
    category: 'Craft',
    custom_category_label: null,
    neighborhood: ' Ari ',
    meeting_point: ' Gate 2 ',
    duration_hours: '2',
    images: [{ url: ' https://img.test/a.jpg ' }],
  },
  studio: { id: 's1', name: ' Ari Clay ' },
};

describe('mapDbBookingToLiveBooking', () => {
  it('maps a full row', () => {
    expect(mapDbBookingToLiveBooking(ROW)).toMatchSnapshot();
  });

  it('maps a row with no joins and nullable fields', () => {
    expect(
      mapDbBookingToLiveBooking({
        ...ROW,
        guest_note: null,
        session: null,
        listing: undefined,
        studio: null,
        payment_verifications: undefined,
        slip_replaced_at: undefined,
        transfer_slip_path: null,
        status: 'checked_in',
        checked_in_at: '2026-12-20T04:00:00Z',
      }),
    ).toMatchSnapshot();
  });

  it('takes the first element of array joins', () => {
    const mapped = mapDbBookingToLiveBooking({
      ...ROW,
      session: [
        ROW.session as never,
        { ...(ROW.session as object), id: 'x' } as never,
      ],
      listing: [ROW.listing as never],
      studio: [ROW.studio as never],
    });
    expect(mapped).toEqual(mapDbBookingToLiveBooking(ROW));
  });

  it('includes selected options only when there are some', () => {
    const option = { id: 'o1', label: 'Kiln', price: 100 } as never;
    expect(
      mapDbBookingToLiveBooking({ ...ROW, selected_options: [option] })
        .selectedOptions,
    ).toEqual([option]);
    const empty = mapDbBookingToLiveBooking({ ...ROW, selected_options: [] });
    expect('selectedOptions' in empty).toBe(false);
  });

  it('resolves the category and its custom label', () => {
    const withListing = (over: object) =>
      mapDbBookingToLiveBooking({
        ...ROW,
        listing: { ...(ROW.listing as object), ...over } as never,
      });
    expect(withListing({ category: 'Nope' }).category).toBe('Other');
    expect(
      withListing({ category: 'Nope', custom_category_label: ' Raku ' })
        .customCategoryLabel,
    ).toBe('Raku');
    expect(
      withListing({ category: 'Other', custom_category_label: '  ' })
        .customCategoryLabel,
    ).toBeUndefined();
    expect(
      withListing({ category: 'Craft', custom_category_label: 'Raku' })
        .customCategoryLabel,
    ).toBeUndefined();
  });

  it('resolves cover images', () => {
    const image = (images: unknown, category = 'Craft') =>
      mapDbBookingToLiveBooking({
        ...ROW,
        listing: { ...(ROW.listing as object), images, category } as never,
      }).activityImage;
    expect(image([{ url: 'data:image/png;base64,AA' }])).toBe(
      'data:image/png;base64,AA',
    );
    expect(image([null, 5, { url: ' ' }, { url: 'img/a.jpg' }])).toBe(
      '/img/a.jpg',
    );
    expect(image([{ url: '/img/b.jpg' }])).toBe('/img/b.jpg');
    expect(image([])).toMatchSnapshot('preset for no images');
    expect(image('nope', 'Other')).toMatchSnapshot('preset for other');
  });

  describe('duration label', () => {
    const START = '2026-12-20T03:00:00.000Z';
    const after = (minutes: number) =>
      new Date(Date.parse(START) + minutes * 60_000).toISOString();
    const label = (session: object | null, hours: unknown = '2') =>
      mapDbBookingToLiveBooking({
        ...ROW,
        session:
          session && ({ ...(ROW.session as object), ...session } as never),
        listing: { ...(ROW.listing as object), duration_hours: hours } as never,
      }).durationLabel;
    const lasting = (minutes: number) =>
      label({ starts_at: START, ends_at: after(minutes) });

    it('comes from the Session, not the Listing', () => {
      expect(lasting(180)).toBe('3 hrs');
      expect(lasting(60)).toBe('1 hr');
      expect(lasting(90)).toBe('1.5 hrs');
      expect(lasting(75)).toBe('1.3 hrs');
      expect(lasting(62)).toBe('1 hr');
      expect(lasting(45)).toBe('45 min');
      expect(lasting(10)).toBe('15 min');
    });

    it.each([
      ['no Session', null],
      ['no start', { starts_at: null }],
      ['no end', { ends_at: null }],
      ['a start that is not a date', { starts_at: 'x' }],
      ['an end that is not a date', { ends_at: 'x' }],
      ['an end at the start', { starts_at: START, ends_at: START }],
      ['an end before the start', { starts_at: START, ends_at: after(-60) }],
    ])('falls back to the Listing, then the default, with %s', (_, session) => {
      expect(label(session, '3')).toBe('3 hrs');
      expect(label(session, 0)).toBe('2 hrs');
      expect(label(session, 'abc')).toBe('2 hrs');
    });
  });

  it('falls back to defaults for blank listing and studio text', () => {
    const mapped = mapDbBookingToLiveBooking({
      ...ROW,
      listing: {
        ...(ROW.listing as object),
        title: ' ',
        neighborhood: ' ',
        meeting_point: ' ',
      } as never,
      studio: { id: 's1', name: ' ' },
    });
    expect(mapped).toMatchObject({
      activityTitle: 'Local Listing',
      neighborhood: 'Bangkok',
      meetingPoint: 'Bangkok',
      hostName: 'Local Studio',
    });
  });

  it('marks checked in from the timestamp or the status', () => {
    expect(
      mapDbBookingToLiveBooking({
        ...ROW,
        checked_in_at: '2026-12-20T04:00:00Z',
      }).checkedIn,
    ).toBe(true);
    expect(mapDbBookingToLiveBooking(ROW).checkedIn).toBe(false);
  });
});

const STATUSES: DbBookingStatus[] = [
  'pending_verification',
  'confirmed',
  'checked_in',
  'rejected',
  'cancelled_refund_pending',
  'refunded',
  'cancelled',
];

describe('booking display helpers', () => {
  it('maps each database status to a tab', () => {
    expect(
      Object.fromEntries(STATUSES.map((s) => [s, mapDbStatusToTabStatus(s)])),
    ).toMatchSnapshot();
  });

  it('detects live bookings', () => {
    expect(isLiveBooking(makeBooking())).toBe(false);
    expect(isLiveBooking(mapDbBookingToLiveBooking(ROW))).toBe(true);
  });

  it('pins the status display for live and local bookings', () => {
    const live = Object.fromEntries(
      STATUSES.map((s) => [
        s,
        getBookingStatusDisplay(
          mapDbBookingToLiveBooking({ ...ROW, status: s }),
        ),
      ]),
    );
    const local = Object.fromEntries(
      (['upcoming', 'completed', 'cancelled'] as const).map((s) => [
        s,
        getBookingStatusDisplay(makeBooking({ status: s })),
      ]),
    );
    expect({ live, local }).toMatchSnapshot();
  });

  it('pins the payment label', () => {
    const liveLabel = (method: 'free' | 'walk_in' | 'promptpay') =>
      formatBookingPaymentLabel(
        mapDbBookingToLiveBooking({ ...ROW, payment_method: method }),
      );
    expect([
      liveLabel('free'),
      liveLabel('walk_in'),
      liveLabel('promptpay'),
    ]).toEqual(['Free booking', 'Walk-in Guest', 'PromptPay']);
    expect(formatBookingPaymentLabel(makeBooking({ totalPrice: 0 }))).toBe(
      'Free booking',
    );
    expect(
      formatBookingPaymentLabel(
        makeBooking({
          totalPrice: 500,
          paymentMethod: 'card',
          cardLast4: '4242',
        }),
      ),
    ).toMatchSnapshot();
  });
});
