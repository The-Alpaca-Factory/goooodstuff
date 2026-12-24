import { afterAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createBookableSession,
  createSession,
  futureIsoRange,
  storeSlip,
} from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';
import {
  findBookingForAttempt,
  type BookingAttempt,
} from '../../src/services/bookingsService';

const HOUR_MS = 60 * 60 * 1000;

const PACKAGES = [
  { id: 'taster', name: 'Taster', price: 0, seatsPerUnit: 1 },
  { id: 'full', name: 'Full class', price: 500, seatsPerUnit: 1 },
];
const PACKAGE_LISTING = {
  pricing_options: PACKAGES,
  promptpay_qr_url: 'https://example.com/static-promptpay-qr.png',
};
const TASTER = [{ id: 'taster', quantity: 1 }];
const FULL = [{ id: 'full', quantity: 1 }];

describe('Booking database rules (#692 #694 #695 #697 #699 #701)', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const studioIds: string[] = [];

  afterAll(async () => {
    for (const studioId of studioIds) {
      await adminClient.from('reviews').delete().eq('studio_id', studioId);
      await adminClient.from('bookings').delete().eq('studio_id', studioId);
    }
    await registry.cleanupAll();
  });

  async function setup(listing: Record<string, unknown> = {}) {
    const host = await registry.createUser({ label: 't27-host' });
    const admin = await registry.createUser({
      label: 't27-admin',
      isAdmin: true,
    });
    const fixture = await createBookableSession({ host, admin, listing });
    studioIds.push(fixture.studioId);
    return { host, admin, ...fixture };
  }

  const newGuest = (displayName?: string) =>
    registry.createUser({ label: 't27-guest', displayName });

  function free(
    guest: TestUserContext,
    sessionId: string,
    extra: Record<string, unknown> = {},
  ) {
    return guest.client.rpc('create_free_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Nok',
      p_guest_contact: '0815550199',
      ...extra,
    });
  }

  async function paid(
    guest: TestUserContext,
    sessionId: string,
    extra: Record<string, unknown> = {},
  ) {
    return guest.client.rpc('create_paid_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Nok',
      p_guest_contact: '0815550199',
      p_transfer_slip_path: await storeSlip(guest),
      ...extra,
    });
  }

  async function seats(sessionId: string): Promise<number> {
    const { data } = await adminClient
      .from('sessions')
      .select('booked_seats')
      .eq('id', sessionId)
      .single();
    return data!.booked_seats;
  }

  async function moveSession(sessionId: string, startsInMs: number) {
    const start = Date.now() + startsInMs;
    const { error } = await adminClient
      .from('sessions')
      .update({
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(start + 2 * HOUR_MS).toISOString(),
      })
      .eq('id', sessionId);
    expect(error).toBeNull();
  }

  describe('#692 Package Option is required', () => {
    it('refuses both checkouts without a Package Option and takes no Seat', async () => {
      const { sessionId } = await setup(PACKAGE_LISTING);
      const guest = await newGuest();

      const freeRes = await free(guest, sessionId);
      const paidRes = await paid(guest, sessionId);

      for (const res of [freeRes, paidRes]) {
        expect(res.error?.message).toBe(
          'Please select at least one package option.',
        );
      }
      expect(await seats(sessionId)).toBe(0);
    });

    it('books a chosen Package Option, and a Listing with none as before', async () => {
      const withPackages = await setup(PACKAGE_LISTING);
      const without = await setup();
      const guest = await newGuest();

      const a = await free(guest, withPackages.sessionId, {
        p_selected_options: TASTER,
      });
      const b = await free(guest, without.sessionId);

      expect(a.error).toBeNull();
      expect(b.error).toBeNull();
    });
  });

  describe('#694 an earlier Booking and a free request', () => {
    it('makes a second Booking after a paid one and takes its Seats', async () => {
      const { sessionId } = await setup(PACKAGE_LISTING);
      const guest = await newGuest();
      const first = await paid(guest, sessionId, { p_selected_options: FULL });
      expect(first.error).toBeNull();

      const second = await free(guest, sessionId, {
        p_selected_options: TASTER,
      });

      expect(second.error).toBeNull();
      expect(second.data.id).not.toBe(first.data.id);
      expect(second.data.payment_method).toBe('free');
      expect(await seats(sessionId)).toBe(2);
    });

    it('returns the same Booking for an identical repeat, with a changed name or note', async () => {
      const { sessionId } = await setup(PACKAGE_LISTING);
      const guest = await newGuest();
      const first = await free(guest, sessionId, {
        p_selected_options: TASTER,
      });

      const repeat = await free(guest, sessionId, {
        p_selected_options: TASTER,
        p_guest_name: 'Other name',
        p_guest_note: 'Other note',
      });

      expect(repeat.error).toBeNull();
      expect(repeat.data.id).toBe(first.data.id);
      expect(await seats(sessionId)).toBe(1);
    });

    it('refuses a free request for different Seats or packages', async () => {
      const plain = await setup({ youth_allowed: true });
      const packaged = await setup({
        ...PACKAGE_LISTING,
        pricing_options: [...PACKAGES, { ...PACKAGES[0], id: 'other' }],
      });
      const guest = await newGuest();
      await free(guest, plain.sessionId);
      await free(guest, packaged.sessionId, { p_selected_options: TASTER });

      const results = [
        await free(guest, plain.sessionId, { p_adults: 2 }),
        await free(guest, plain.sessionId, { p_adults: 0, p_youths: 1 }),
        await free(guest, packaged.sessionId, {
          p_selected_options: [{ id: 'other', quantity: 1 }],
        }),
        await free(guest, packaged.sessionId, {
          p_selected_options: [{ id: 'taster', quantity: 2 }],
        }),
      ];

      for (const res of results) {
        expect(res.error?.message).toBe(
          'You already have a free booking for this session',
        );
      }
      expect(await seats(plain.sessionId)).toBe(1);
      expect(await seats(packaged.sessionId)).toBe(1);
    });
  });

  describe('#480 the Booking found after a lost answer', () => {
    const attempt = (
      sessionId: string,
      paymentMethod: BookingAttempt['paymentMethod'],
      selectedOptions?: BookingAttempt['selectedOptions'],
    ): BookingAttempt => ({
      sessionId,
      adults: selectedOptions?.reduce((n, o) => n + o.quantity, 0) ?? 1,
      youths: 0,
      paymentMethod,
      selectedOptions,
      startedAt: new Date().toISOString(),
    });

    const find = async (guest: TestUserContext, value: BookingAttempt) =>
      (await findBookingForAttempt(guest.id, value, guest.client)).booking
        ?.id ?? null;

    it('does not take a paid Booking for a free request, or the reverse', async () => {
      const paidFirst = await setup(PACKAGE_LISTING);
      const freeFirst = await setup(PACKAGE_LISTING);
      const guest = await newGuest();
      await paid(guest, paidFirst.sessionId, { p_selected_options: FULL });
      await free(guest, freeFirst.sessionId, { p_selected_options: TASTER });

      expect(
        await find(guest, attempt(paidFirst.sessionId, 'free', TASTER)),
      ).toBeNull();
      expect(
        await find(guest, attempt(freeFirst.sessionId, 'promptpay', FULL)),
      ).toBeNull();
    });

    it('finds the same packages in any order, and no others', async () => {
      const { sessionId } = await setup(PACKAGE_LISTING);
      const guest = await newGuest();
      const made = await paid(guest, sessionId, {
        p_adults: 2,
        p_selected_options: [...TASTER, ...FULL],
      });
      expect(made.error).toBeNull();

      expect(
        await find(
          guest,
          attempt(sessionId, 'promptpay', [...FULL, ...TASTER]),
        ),
      ).toBe(made.data!.id);
      expect(
        await find(
          guest,
          attempt(sessionId, 'promptpay', [{ id: 'full', quantity: 2 }]),
        ),
      ).toBeNull();
    });
  });

  describe('#695 the Transfer Slip file must be stored', () => {
    it('refuses a path with no file, holding no Seat', async () => {
      const { sessionId } = await setup({ price: 500 });
      const guest = await newGuest();

      const res = await paid(guest, sessionId, {
        p_transfer_slip_path: `${guest.id}/missing.png`,
      });

      expect(res.error?.message).toBe(
        'Your Transfer Slip was not uploaded. Please choose it again.',
      );
      expect(await seats(sessionId)).toBe(0);
    });

    it('refuses a replacement path with no file', async () => {
      const { sessionId } = await setup({ price: 500 });
      const guest = await newGuest();
      const booked = await paid(guest, sessionId);
      expect(booked.error).toBeNull();
      await adminClient.from('payment_verifications').insert({
        booking_id: booked.data.id,
        provider: 'test',
        status: 'mismatch',
      });

      const missing = await guest.client.rpc('guest_replace_transfer_slip', {
        p_booking_id: booked.data.id,
        p_new_path: `${guest.id}/missing.png`,
      });
      const stored = await guest.client.rpc('guest_replace_transfer_slip', {
        p_booking_id: booked.data.id,
        p_new_path: await storeSlip(guest),
      });

      expect(missing.error?.message).toBe(
        'Your Transfer Slip was not uploaded. Please choose it again.',
      );
      expect(stored.error).toBeNull();
    });
  });

  describe('#697 youth Seats on a Free Listing', () => {
    it('refuses them when the Listing does not allow them', async () => {
      const { sessionId } = await setup();
      const guest = await newGuest();

      const res = await free(guest, sessionId, { p_youths: 1 });

      expect(res.error?.message).toBe(
        'This listing does not allow youth guests',
      );
      expect(await seats(sessionId)).toBe(0);
    });

    it('takes them when the Listing allows them', async () => {
      const { sessionId } = await setup({ youth_allowed: true });
      const guest = await newGuest();

      const res = await free(guest, sessionId, { p_youths: 1 });

      expect(res.error).toBeNull();
      expect(await seats(sessionId)).toBe(2);
    });
  });

  describe('#701 Guest name, contact and note limits', () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [
        { p_guest_name: 'a'.repeat(101) },
        'Guest name must be 100 characters or fewer',
      ],
      [
        { p_guest_contact: '1'.repeat(101) },
        'Guest contact must be 100 characters or fewer',
      ],
      [
        { p_guest_note: 'a'.repeat(281) },
        'Guest note must be 280 characters or fewer',
      ],
      [
        { p_guest_contact: '-' },
        'Guest contact must include a letter or a number',
      ],
      [
        { p_guest_contact: '@ 🙂 ()+' },
        'Guest contact must include a letter or a number',
      ],
    ];

    it.each(cases)(
      'refuses %o on every kind of Booking',
      async (args, text) => {
        const freeListing = await setup();
        const paidListing = await setup({ price: 500 });
        const guest = await newGuest();

        const results = [
          await free(guest, freeListing.sessionId, args),
          await paid(guest, paidListing.sessionId, args),
          await freeListing.host.client.rpc('host_add_walk_in_guest', {
            p_session_id: freeListing.sessionId,
            p_guest_name: 'Walk in',
            p_guest_contact: '0815550199',
            p_adults: 1,
            p_youths: 0,
            ...args,
          }),
        ];

        for (const res of results) expect(res.error?.message).toBe(text);
        expect(await seats(freeListing.sessionId)).toBe(0);
        expect(await seats(paidListing.sessionId)).toBe(0);
      },
    );

    it('accepts values at the limits, and Thai letters and digits', async () => {
      const guest = await newGuest();
      for (const args of [
        {
          p_guest_name: 'ก'.repeat(100),
          p_guest_contact: 'ก'.repeat(100),
          p_guest_note: 'ก'.repeat(280),
        },
        { p_guest_name: 'สมหญิง ใจดี', p_guest_contact: 'ไลน์ไอดี' },
        { p_guest_contact: '๐๘๑-๕๕๕' },
      ]) {
        const { sessionId } = await setup();
        const res = await free(guest, sessionId, args);
        expect(res.error).toBeNull();
      }
    });

    it('keeps an empty Walk-in contact', async () => {
      const { host, sessionId } = await setup();

      const res = await host.client.rpc('host_add_walk_in_guest', {
        p_session_id: sessionId,
        p_guest_name: 'Walk in',
        p_guest_contact: '',
        p_adults: 1,
        p_youths: 0,
      });

      expect(res.error).toBeNull();
    });

    it('cuts a name that comes from the profile to 100', async () => {
      const longName = 'น'.repeat(120);
      const guest = await newGuest(longName);
      const a = await setup();
      const b = await setup({ price: 500 });

      const blank = await free(guest, a.sessionId, { p_guest_name: '' });
      const sent = await paid(guest, b.sessionId, { p_guest_name: longName });

      expect(blank.data?.guest_name).toBe('น'.repeat(100));
      expect(sent.data?.guest_name).toBe('น'.repeat(100));
    });
  });

  describe('#699 own Listing, Check-in window and early Review', () => {
    it('refuses a Booking from the Studio owner', async () => {
      const freeListing = await setup();
      const paidListing = await setup({ price: 500 });

      const a = await free(freeListing.host, freeListing.sessionId);
      const b = await paid(paidListing.host, paidListing.sessionId);

      expect(a.error?.message).toBe('You cannot book your own listing');
      expect(b.error?.message).toBe('You cannot book your own listing');
    });

    it('refuses a Review from the Studio owner, also with an old Booking', async () => {
      const { host, sessionId, listingId } = await setup();
      const guest = await newGuest();
      const booked = await free(guest, sessionId);
      await moveSession(sessionId, -3 * HOUR_MS);
      // A Booking the owner made before this rule
      await adminClient
        .from('bookings')
        .update({ guest_user_id: host.id })
        .eq('id', booked.data.id);

      const res = await host.client.rpc('submit_listing_review', {
        p_listing_id: listingId,
        p_rating: 5,
      });

      expect(res.error?.message).toBe('You cannot review your own listing');
    });

    it('opens Check-in 12 hours before the start', async () => {
      const { host, sessionId } = await setup();
      const booked = await free(await newGuest(), sessionId);
      const checkIn = () =>
        host.client.rpc('host_check_in_booking', {
          p_booking_id: booked.data.id,
        });

      await moveSession(sessionId, 12 * HOUR_MS + 60_000);
      const early = await checkIn();
      await moveSession(sessionId, 12 * HOUR_MS - 60_000);
      const open = await checkIn();

      expect(early.error?.message).toBe(
        'Check-in opens 12 hours before the Session starts',
      );
      expect(open.error).toBeNull();
      expect(open.data.status).toBe('checked_in');
    });

    it('refuses a Review from a Checked In Guest until the Session starts', async () => {
      const { host, sessionId, listingId } = await setup();
      const guest = await newGuest();
      await moveSession(sessionId, 2 * HOUR_MS);
      const booked = await free(guest, sessionId);
      const checkedIn = await host.client.rpc('host_check_in_booking', {
        p_booking_id: booked.data.id,
      });
      expect(checkedIn.error).toBeNull();
      const review = () =>
        guest.client.rpc('submit_listing_review', {
          p_listing_id: listingId,
          p_rating: 5,
        });

      const early = await review();
      await moveSession(sessionId, -60_000);
      const started = await review();

      expect(early.error?.message).toBe(
        'Only verified guests who have checked in or completed a confirmed session can review this listing',
      );
      expect(started.error).toBeNull();
    });

    it('keeps an old Booking over the limits able to change status', async () => {
      const { host, listingId, sessionId } = await setup();
      const guest = await newGuest();
      const second = await createSession(host.client, listingId, {
        ...futureIsoRange(5),
      });
      const booked = [
        await free(guest, sessionId),
        await free(guest, second),
      ].map((res) => res.data);
      await moveSession(sessionId, 2 * HOUR_MS);
      // Old rows predate the trigger, so only the database owner can make one
      const tx = await openTransaction(
        `alter table public.bookings disable trigger user;
         update public.bookings
            set guest_name = repeat('a', 300), guest_contact = '-', guest_note = repeat('a', 900)
          where session_id in ('${sessionId}', '${second}');
         alter table public.bookings enable trigger user`,
      );
      await tx.commit();

      const checkedIn = await host.client.rpc('host_check_in_booking', {
        p_booking_id: booked[0].id,
      });
      const cancelled = await guest.client.rpc('guest_cancel_booking', {
        p_booking_id: booked[1].id,
      });

      expect(checkedIn.error).toBeNull();
      expect(cancelled.error).toBeNull();
    });
  });
});
