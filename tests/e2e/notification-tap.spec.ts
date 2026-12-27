import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { test, expect } from './fixtures';
import { formatDateShort } from '../../shared/utils/format';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var ${name} for the E2E suite.`);
  }
  return value;
}

const SUPABASE_URL = requireEnv('VITE_SUPABASE_URL');
const SUPABASE_ANON_KEY = requireEnv('VITE_SUPABASE_ANON_KEY');
const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
const SUPABASE_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

const NODE_CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

test.describe('Tapping a Notification marks it read and opens its screen', () => {
  const token = crypto.randomBytes(3).toString('hex');
  let admin: SupabaseClient;
  let hostId = '';
  let guestId = '';
  let studioId = '';
  let listingId = '';
  let listingSlug = '';
  let sessionId = '';
  let targetDate = '';
  let bookingId = '';
  let hostSession: unknown = null;
  let guestSession: unknown = null;

  async function createUser(role: 'host' | 'guest') {
    const email = `e2e-notif-${role}-${token}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Notif ${role}` },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create ${role}: ${error?.message}`);
    }
    const { error: profileError } = await admin
      .from('profiles')
      .update({
        display_name: `Notif ${role}`,
        onboarding_completed: true,
        contact_phone_or_line: '089-555-0188',
      })
      .eq('id', data.user.id);
    if (profileError) throw new Error(profileError.message);
    const anon = createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      NODE_CLIENT_OPTIONS,
    );
    const { data: signIn, error: signInError } =
      await anon.auth.signInWithPassword({ email, password });
    if (signInError || !signIn.session) {
      throw new Error(`Failed to sign in ${role}: ${signInError?.message}`);
    }
    return { id: data.user.id, session: signIn.session };
  }

  test.beforeAll(async () => {
    admin = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      NODE_CLIENT_OPTIONS,
    );
    const host = await createUser('host');
    const guest = await createUser('guest');
    hostId = host.id;
    guestId = guest.id;
    hostSession = host.session;
    guestSession = guest.session;

    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Notif Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio) throw new Error(studioError?.message);
    studioId = studio.id as string;

    listingSlug = `notif-pottery-${token}`;
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: `Notif Pottery ${token}`,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 0,
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing) throw new Error(listingError?.message);
    listingId = listing.id as string;

    const { data: sessions, error: sessionError } = await admin
      .from('sessions')
      .insert(
        [3, 5].map((days) => {
          const startsAt = new Date(Date.now() + days * DAY_MS);
          return {
            listing_id: listingId,
            starts_at: startsAt.toISOString(),
            ends_at: new Date(startsAt.getTime() + 2 * 3600_000).toISOString(),
            capacity: 8,
          };
        }),
      )
      .select('id, starts_at')
      .order('starts_at');
    if (sessionError || !sessions) throw new Error(sessionError?.message);
    sessionId = sessions[1].id as string;
    targetDate = new Date(sessions[1].starts_at as string).toLocaleDateString(
      'en-CA',
      { timeZone: 'Asia/Bangkok' },
    );

    const { data: booking, error: bookingError } = await admin
      .from('bookings')
      .insert({
        session_id: sessionId,
        listing_id: listingId,
        studio_id: studioId,
        guest_user_id: guestId,
        guest_name: 'Notif guest',
        guest_contact: '089-555-0188',
        ticket_code: `GS-N${token.toUpperCase()}`,
        adults: 1,
        unit_price_snapshot: 0,
        subtotal: 0,
        total: 0,
        cancellation_policy_snapshot: 'free_24h',
        status: 'confirmed',
      })
      .select('id')
      .single();
    if (bookingError || !booking) throw new Error(bookingError?.message);
    bookingId = booking.id as string;

    const { error: notifError } = await admin.from('notifications').insert([
      {
        recipient_id: hostId,
        event: 'slip_uploaded',
        booking_id: bookingId,
        studio_id: studioId,
      },
      {
        recipient_id: guestId,
        event: 'booking_approved',
        booking_id: bookingId,
        studio_id: studioId,
      },
    ]);
    if (notifError) throw new Error(notifError.message);
  });

  test.afterAll(async () => {
    await admin.from('notifications').delete().eq('studio_id', studioId);
    await admin.from('bookings').delete().eq('listing_id', listingId);
    await admin.from('sessions').delete().eq('listing_id', listingId);
    await admin.from('listings').delete().eq('id', listingId);
    await admin.from('studios').delete().eq('id', studioId);
    for (const id of [guestId, hostId]) {
      if (id) await admin.auth.admin.deleteUser(id);
    }
  });

  async function signIn(
    context: import('@playwright/test').BrowserContext,
    session: unknown,
  ) {
    await context.addInitScript(
      ({ key, serialized }) => {
        window.localStorage.setItem(key, serialized);
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(session) },
    );
  }

  async function readAt(recipientId: string): Promise<string | null> {
    const { data } = await admin
      .from('notifications')
      .select('read_at')
      .eq('recipient_id', recipientId)
      .single();
    return (data?.read_at as string | null) ?? null;
  }

  test('a Host tap opens the Guest List on the Session and back returns to the list', async ({
    page,
    context,
  }) => {
    await signIn(context, hostSession);
    await page.goto('/notifications');
    const item = page.getByRole('button', { name: /New Transfer Slip/ });
    await expect(item).toBeVisible();
    await expect(page.locator('[data-unread="true"]')).toHaveCount(1);

    await item.click();
    await expect(page).toHaveURL(
      new RegExp(`/host/${listingSlug}/guests\\?session=${sessionId}$`),
    );
    await expect(
      page.locator('button[aria-pressed="true"]').filter({
        hasText: formatDateShort(targetDate, 'en'),
      }),
    ).toHaveCount(1);
    await expect.poll(() => readAt(hostId)).not.toBeNull();

    await page.getByRole('button', { name: 'Back to Notifications' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.locator('[data-unread="true"]')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Mark all as read' }),
    ).toHaveCount(0);
  });

  test('an unknown session id leaves the Guest List on All dates', async ({
    page,
    context,
  }) => {
    await signIn(context, hostSession);
    await page.goto(
      `/host/${listingSlug}/guests?session=00000000-0000-0000-0000-000000000000`,
    );
    await expect(
      page.getByRole('heading', { name: 'Guest List' }),
    ).toBeVisible();
    await expect(
      page.locator('button[aria-pressed="true"]').first(),
    ).toHaveText(/^All/);
  });

  test('a Guest tap opens the Ticket and back returns to the list', async ({
    page,
    context,
  }) => {
    await signIn(context, guestSession);
    await page.goto('/notifications');
    await expect(page.locator('[data-unread="true"]')).toHaveCount(1);

    await page
      .getByRole('button', { name: /Your Booking was approved/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`/booking/${bookingId}/ticket$`));
    await expect.poll(() => readAt(guestId)).not.toBeNull();

    await page.getByRole('button', { name: 'Back to Notifications' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await page.reload();
    await expect(page.locator('[data-unread="true"]')).toHaveCount(0);
  });
});
