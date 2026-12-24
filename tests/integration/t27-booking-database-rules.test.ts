import { afterAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createBookableSession, storeSlip } from './helpers/fixtures';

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
});
