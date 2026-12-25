import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../worker/api';
import {
  createBookableSession,
  storeSlip,
  studioRow,
} from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';
import {
  createAdminClient,
  createAnonClient,
  SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_URL,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

describe('T32 (#768): delete an empty User', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let platformAdmin: TestUserContext;
  let sessionId: string;
  let listingId: string;
  let paidListingId: string;

  const newUser = (label: string) =>
    registry.createUser({ label: `t32-${label}` });
  const deleteEmpty = (userId: string) =>
    admin.rpc('delete_empty_user', { p_user_id: userId });
  const exists = async (userId: string) => {
    const { data } = await admin.auth.admin.getUserById(userId);
    const profile = await admin.from('profiles').select('id').eq('id', userId);
    expect(profile.data).toHaveLength(data.user ? 1 : 0);
    return data.user !== null;
  };
  const book = (guest: TestUserContext) =>
    guest.client.rpc('create_free_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'T32 Guest',
      p_guest_contact: '0812345678',
    });
  const run = async (sql: string) => {
    const tx = await openTransaction(sql);
    await tx.commit();
  };
  const identity = (userId: string, providerId: string) =>
    `insert into auth.identities (user_id, provider, provider_id, identity_data, created_at, updated_at, last_sign_in_at)
     values ('${userId}', 'facebook', '${providerId}', '{"sub":"${providerId}"}', now(), now(), now())`;
  const expectRefused = async (userId: string) => {
    const { data, error } = await deleteEmpty(userId);
    expect(error).toBeNull();
    expect(data).toBe(false);
    expect(await exists(userId)).toBe(true);
  };

  beforeAll(async () => {
    platformAdmin = await registry.createUser({
      label: 't32-admin',
      isAdmin: true,
    });
    const host = await newUser('host');
    ({ sessionId, listingId } = await createBookableSession({
      host,
      admin: platformAdmin,
    }));
    const paidHost = await newUser('paid-host');
    ({ listingId: paidListingId } = await createBookableSession({
      host: paidHost,
      admin: platformAdmin,
      listing: { price: 500 },
    }));
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('deletes an empty User, the profile and every Sign-in Method, and a second call is harmless', async () => {
    const user = await newUser('empty');
    const other = await newUser('other');
    const providerId = `t32-${user.id}`;
    await run(identity(user.id, providerId));

    expect((await deleteEmpty(user.id)).data).toBe(true);
    expect(await exists(user.id)).toBe(false);
    // The same Facebook login can now be connected to another User
    await run(identity(other.id, providerId));

    expect((await deleteEmpty(user.id)).data).toBe(true);
    expect(await exists(other.id)).toBe(true);
  });

  it('refuses a User who finished onboarding', async () => {
    const user = await newUser('onboarded');
    await user.client
      .from('profiles')
      .update({ onboarding_completed: true })
      .eq('id', user.id);
    await expectRefused(user.id);
  });

  it('refuses a Platform Admin', async () => {
    await expectRefused(platformAdmin.id);
  });

  it('refuses a User with a Studio', async () => {
    const user = await newUser('studio');
    const { error } = await user.client.from('studios').insert(studioRow(user));
    expect(error).toBeNull();
    await expectRefused(user.id);
  });

  it('refuses a User with a Booking, which keeps its Guest', async () => {
    const user = await newUser('booking');
    const { data: booking, error } = await book(user);
    expect(error).toBeNull();
    await expectRefused(user.id);
    const { data } = await admin
      .from('bookings')
      .select('guest_user_id')
      .eq('id', booking.id)
      .single();
    expect(data?.guest_user_id).toBe(user.id);
  });

  it('refuses a User with a review', async () => {
    const user = await newUser('review');
    const guest = await newUser('review-guest');
    const { data: booking } = await book(guest);
    const { error } = await admin.from('reviews').insert({
      listing_id: booking.listing_id,
      booking_id: booking.id,
      user_id: user.id,
      reviewer_name: 'T32',
      rating: 5,
      comment: 'Good',
    });
    expect(error).toBeNull();
    await expectRefused(user.id);
  });

  it('refuses a User with an uploaded file', async () => {
    const user = await newUser('upload');
    await storeSlip(user);
    await expectRefused(user.id);
  });

  // Only get_payment_details writes this table, so an aged read is inserted directly
  const readAt = (userId: string, minutesAgo: number) =>
    run(`insert into public.payment_detail_reads (user_id, listing_id, read_at)
         values ('${userId}', '${listingId}', now() - interval '${minutesAgo} minutes')`);

  it('refuses a User with a recent payment detail read, so the limit does not reset', async () => {
    const user = await newUser('read');
    const { data, error } = await user.client.rpc('get_payment_details', {
      p_listing_id: paidListingId,
    });
    expect(error).toBeNull();
    expect(data).not.toBeNull();
    await expectRefused(user.id);

    const earlier = await newUser('read-59');
    await readAt(earlier.id, 59);
    await expectRefused(earlier.id);
  });

  it('deletes a User whose payment detail read is older than the limit window', async () => {
    const user = await newUser('read-old');
    await readAt(user.id, 61);
    expect((await deleteEmpty(user.id)).data).toBe(true);
    expect(await exists(user.id)).toBe(false);
  });

  it('lets only the service role run the function', async () => {
    const user = await newUser('rpc');
    const target = await newUser('rpc-target');
    for (const client of [createAnonClient(), user.client]) {
      for (const id of [user.id, target.id]) {
        const { error } = await client.rpc('delete_empty_user', {
          p_user_id: id,
        });
        expect(error?.code).toBe('42501');
      }
    }
    expect(await exists(user.id)).toBe(true);
    expect(await exists(target.id)).toBe(true);
  });

  it('through the Worker, deletes only the caller and answers 401 without a token', async () => {
    const user = await newUser('worker');
    const target = await newUser('worker-target');
    const token = (await user.client.auth.getSession()).data.session
      ?.access_token;
    const call = (authorization?: string) =>
      app.request(
        '/api/account/delete-empty',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authorization ? { Authorization: authorization } : {}),
          },
          body: JSON.stringify({ userId: target.id }),
        },
        {
          SUPABASE_URL,
          SUPABASE_ANON_KEY,
          SUPABASE_SERVICE_ROLE_KEY,
        } as never,
      );

    expect((await call()).status).toBe(401);
    expect((await call('Bearer not-a-token')).status).toBe(401);
    expect(await exists(user.id)).toBe(true);

    expect((await call(`Bearer ${token}`)).status).toBe(200);
    expect(await exists(user.id)).toBe(false);
    expect(await exists(target.id)).toBe(true);
    // The token stays valid for a while, so the second call reaches the database again
    expect((await call(`Bearer ${token}`)).status).toBe(200);
  });

  describe('at the same moment as a new row of the User', () => {
    // Starts `second` while `first` is uncommitted, and commits only once `second` waits for it
    async function race<T>(first: string, second: () => PromiseLike<T>) {
      const tx = await openTransaction(first);
      try {
        const pending = Promise.resolve(second());
        let blocked = false;
        for (let i = 0; i < 100 && !blocked; i++) {
          blocked = await tx.isBlockingSomeone();
        }
        expect(blocked).toBe(true);
        await tx.commit();
        return await pending;
      } finally {
        await tx.commit();
      }
    }

    const insertStudio = (userId: string) =>
      `insert into public.studios (owner_id, name, bio, primary_neighborhood, teaching_categories)
       values ('${userId}', 'T32 ${userId}', 'Race', 'Ari', '{Craft}')`;
    const insertBooking = (userId: string) =>
      `set local request.jwt.claim.sub = '${userId}';
       select public.create_free_booking('${sessionId}', 1, 0, 'T32 Guest', '0812345678')`;

    const readPayment = (userId: string) =>
      `set local request.jwt.claim.sub = '${userId}';
       select public.get_payment_details('${paidListingId}')`;

    it('waits for an uncommitted payment detail read and then refuses', async () => {
      const user = await newUser('race-read');
      const result = await race(readPayment(user.id), () =>
        deleteEmpty(user.id),
      );
      expect(result.error).toBeNull();
      expect(result.data).toBe(false);
      expect(await exists(user.id)).toBe(true);
    });

    it('makes a later payment detail read wait and then fail', async () => {
      const user = await newUser('race-read-late');
      const result = await race(
        `select public.delete_empty_user('${user.id}')`,
        () =>
          user.client.rpc('get_payment_details', {
            p_listing_id: paidListingId,
          }),
      );
      // Not a deadlock: the read fails only because the Auth user is gone
      expect(result.error?.code).toBe('23503');
      expect(result.data).toBeNull();
      expect(await exists(user.id)).toBe(false);
    });

    const finishOnboarding = (userId: string) =>
      `update public.profiles set onboarding_completed = true where id = '${userId}'`;

    it('does not deadlock with a token refresh of the same User', async () => {
      const user = await newUser('race-refresh');
      // Auth locks the session, then updates the Auth user
      const tx = await openTransaction(
        `select 1 from auth.sessions where user_id = '${user.id}' for update`,
      );
      try {
        const pending = Promise.resolve(deleteEmpty(user.id));
        let blocked = false;
        for (let i = 0; i < 100 && !blocked; i++) {
          blocked = await tx.isBlockingSomeone();
        }
        expect(blocked).toBe(true);
        await tx.run(
          `update auth.users set updated_at = now() where id = '${user.id}'`,
        );
        await tx.commit();
        const result = await pending;
        expect(result.error).toBeNull();
        expect(result.data).toBe(true);
      } finally {
        await tx.commit();
      }
    });

    it.each([
      ['Studio', insertStudio, 'studios', 'owner_id'],
      ['Booking', insertBooking, 'bookings', 'guest_user_id'],
      ['finished onboarding', finishOnboarding, 'profiles', 'id'],
    ])(
      'waits for an uncommitted %s and then refuses',
      async (_name, insert, table, column) => {
        const user = await newUser('race-first');
        const result = await race(insert(user.id), () => deleteEmpty(user.id));
        expect(result.data).toBe(false);
        expect(await exists(user.id)).toBe(true);
        const { data } = await admin
          .from(table)
          .select('id')
          .eq(column, user.id);
        expect(data).toHaveLength(1);
      },
    );

    it('makes a later Studio wait and then fail, so none is lost', async () => {
      const user = await newUser('race-studio');
      const result = await race(
        `select public.delete_empty_user('${user.id}')`,
        () => user.client.from('studios').insert(studioRow(user)),
      );
      expect(result.error?.code).toBe('23503');
      expect(await exists(user.id)).toBe(false);
    });

    it('makes a later Booking wait and then fail, so none is lost', async () => {
      const user = await newUser('race-booking');
      const seats = async () =>
        (
          await admin
            .from('sessions')
            .select('booked_seats')
            .eq('id', sessionId)
            .single()
        ).data?.booked_seats;
      const before = await seats();
      const result = await race(
        `select public.delete_empty_user('${user.id}')`,
        () => book(user),
      );
      expect(result.error).not.toBeNull();
      expect(result.data).toBeNull();
      // Other tests in this file book the same Session, one at a time
      expect(await seats()).toBe(before);
    });
  });
});
