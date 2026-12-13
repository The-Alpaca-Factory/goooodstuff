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
  listingRow,
} from './helpers/fixtures';

describe('Listing security guards (#58 safe URLs, #59 server-computed ratings, #221 RPC-only session updates)', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);

  let hostUser: TestUserContext;
  let otherUser: TestUserContext;
  let adminUser: TestUserContext;
  let studioId = '';

  const guardListing = (extra: Record<string, unknown> = {}) => ({
    title: 'Thonglor Natural Wine Social',
    tagline: 'Taste four natural wines with a local sommelier.',
    category: 'Social',
    neighborhood: 'Thonglor',
    meeting_point: 'Thonglor Soi 10',
    max_group_size: 10,
    status: 'paused',
    ...extra,
  });

  beforeAll(async () => {
    [hostUser, otherUser, adminUser] = await Promise.all([
      registry.createUser({ label: 'guard-host', displayName: 'Guard Host' }),
      registry.createUser({ label: 'guard-other' }),
      registry.createUser({ label: 'guard-admin', isAdmin: true }),
    ]);
    studioId = await createStudio(hostUser, { approvedBy: adminUser });
  });

  afterAll(async () => {
    if (studioId) {
      await adminClient.from('listings').delete().eq('studio_id', studioId);
      await adminClient.from('studios').delete().eq('id', studioId);
    }
    await registry.cleanupAll();
  });

  describe('server-computed ratings (#59)', () => {
    it('ignores rating_avg and review_count that a Host sends on insert', async () => {
      const { data: created, error: insertErr } = await hostUser.client
        .from('listings')
        .insert(
          listingRow(
            studioId,
            guardListing({ rating_avg: 4.9, review_count: 500 }),
          ),
        )
        .select('id, rating_avg, review_count')
        .single();
      expect(insertErr).toBeNull();
      expect(Number(created!.rating_avg)).toBe(0);
      expect(created!.review_count).toBe(0);
    });

    it('ignores rating_avg and review_count that a Host sends on update', async () => {
      const listing = await createListing(
        hostUser.client,
        studioId,
        guardListing(),
      );

      const { error: updateErr } = await hostUser.client
        .from('listings')
        .update({
          rating_avg: 5,
          review_count: 999,
          title: 'Renamed Wine Social',
        })
        .eq('id', listing.id);
      expect(updateErr).toBeNull();

      const { data: after } = await adminClient
        .from('listings')
        .select('title, rating_avg, review_count')
        .eq('id', listing.id)
        .single();
      expect(after!.title).toBe('Renamed Wine Social');
      expect(Number(after!.rating_avg)).toBe(0);
      expect(after!.review_count).toBe(0);
    });

    it('still lets the service role set ratings, for seeds and admin tools', async () => {
      const listing = await createListing(
        hostUser.client,
        studioId,
        guardListing(),
      );
      const { error } = await adminClient
        .from('listings')
        .update({ rating_avg: 4.5, review_count: 2 })
        .eq('id', listing.id);
      expect(error).toBeNull();
      const { data } = await adminClient
        .from('listings')
        .select('rating_avg, review_count')
        .eq('id', listing.id)
        .single();
      expect(Number(data!.rating_avg)).toBe(4.5);
      expect(data!.review_count).toBe(2);
    });
  });

  describe('safe URLs (#58)', () => {
    it.each([
      'javascript:alert(1)',
      'http://example.com/qr.png',
      'data:text/html,hi',
    ])('rejects the PromptPay QR URL %s', async (unsafe) => {
      const { error } = await hostUser.client
        .from('listings')
        .insert(
          listingRow(
            studioId,
            guardListing({ price: 0, promptpay_qr_url: unsafe }),
          ),
        );
      expect(error?.code).toBe('23514');
    });

    it('accepts an https PromptPay QR URL', async () => {
      const { error } = await hostUser.client.from('listings').insert(
        listingRow(
          studioId,
          guardListing({
            promptpay_qr_url: 'https://storage.example.com/promptpay/qr.png',
          }),
        ),
      );
      expect(error).toBeNull();
    });

    it('rejects a cover image with an unsafe URL', async () => {
      const { error } = await hostUser.client.from('listings').insert(
        listingRow(
          studioId,
          guardListing({
            images: [{ url: 'javascript:alert(1)', alt: 'Cover' }],
          }),
        ),
      );
      expect(error?.code).toBe('23514');
    });

    it('accepts cover images with https and app paths', async () => {
      const { error } = await hostUser.client.from('listings').insert(
        listingRow(
          studioId,
          guardListing({
            images: [
              { url: 'https://images.example.com/cover.jpg', alt: 'Cover' },
              { url: '/images/activities/pottery-1.webp', alt: 'Pottery' },
            ],
          }),
        ),
      );
      expect(error).toBeNull();
    });
  });

  describe('session updates (#221)', () => {
    const startsAt = '2030-01-10T03:00:00.000Z';
    const endsAt = '2030-01-10T05:00:00.000Z';
    let sessionId = '';

    async function readSession() {
      const { data, error } = await adminClient
        .from('sessions')
        .select('capacity, booked_seats, starts_at, ends_at, status')
        .eq('id', sessionId)
        .single();
      if (error || !data)
        throw new Error(`Read session failed: ${error?.message}`);
      return data;
    }

    beforeEach(async () => {
      const listing = await createListing(
        hostUser.client,
        studioId,
        guardListing(),
      );
      sessionId = await createSession(hostUser.client, listing.id, {
        starts_at: startsAt,
        ends_at: endsAt,
        capacity: 5,
      });

      const { error: seatErr } = await adminClient
        .from('sessions')
        .update({ booked_seats: 2 })
        .eq('id', sessionId);
      if (seatErr)
        throw new Error(`Seed booked seats failed: ${seatErr.message}`);
    });

    it('changes no row when a Host updates booked_seats or times directly', async () => {
      const { data: seatRows, error: seatErr } = await hostUser.client
        .from('sessions')
        .update({ booked_seats: 0 })
        .eq('id', sessionId)
        .select('id');
      expect(seatErr).toBeNull();
      expect(seatRows).toEqual([]);

      const { data: timeRows, error: timeErr } = await hostUser.client
        .from('sessions')
        .update({
          starts_at: '2020-01-01T03:00:00.000Z',
          ends_at: '2020-01-01T05:00:00.000Z',
        })
        .eq('id', sessionId)
        .select('id');
      expect(timeErr).toBeNull();
      expect(timeRows).toEqual([]);

      const after = await readSession();
      expect(after.booked_seats).toBe(2);
      expect(new Date(after.starts_at).toISOString()).toBe(startsAt);
      expect(new Date(after.ends_at).toISOString()).toBe(endsAt);
    });

    it('still lets the owning Host edit through host_update_session', async () => {
      const newStarts = '2030-01-11T03:00:00.000Z';
      const newEnds = '2030-01-11T06:00:00.000Z';
      const { data, error } = await hostUser.client.rpc('host_update_session', {
        p_session_id: sessionId,
        p_capacity: 8,
        p_starts_at: newStarts,
        p_ends_at: newEnds,
      });
      expect(error).toBeNull();
      expect(data?.capacity).toBe(8);

      const after = await readSession();
      expect(after.capacity).toBe(8);
      expect(after.booked_seats).toBe(2);
      expect(after.status).toBe('open');
      expect(new Date(after.starts_at).toISOString()).toBe(newStarts);
      expect(new Date(after.ends_at).toISOString()).toBe(newEnds);
    });

    it('rejects a capacity below booked seats through host_update_session', async () => {
      const { error: belowBooked } = await hostUser.client.rpc(
        'host_update_session',
        { p_session_id: sessionId, p_capacity: 1 },
      );
      expect(belowBooked?.code).toBe('23514');
      expect((await readSession()).capacity).toBe(5);
    });

    it('rejects host_update_session from a user who does not own the Listing', async () => {
      const { error: notOwner } = await otherUser.client.rpc(
        'host_update_session',
        { p_session_id: sessionId, p_capacity: 9 },
      );
      expect(notOwner?.code).toBe('42501');
      expect((await readSession()).capacity).toBe(5);
    });
  });
});
