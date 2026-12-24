import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  createClient,
  type Session as SupabaseSession,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

interface TestUser {
  id: string;
  session: SupabaseSession;
  client: SupabaseClient;
}

async function createUser(
  admin: SupabaseClient,
  label: string,
  name: string,
): Promise<TestUser> {
  const token = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const email = `e2e-rules-${label}-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  await admin
    .from('profiles')
    .update({
      display_name: name,
      onboarding_completed: true,
      contact_phone_or_line: '081-234-5678',
    })
    .eq('id', data.user.id);
  const client = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
  const { data: signedIn, error: signInError } =
    await client.auth.signInWithPassword({ email, password });
  if (signInError || !signedIn.session) {
    throw new Error(`signIn: ${signInError?.message}`);
  }
  return { id: data.user.id, session: signedIn.session, client };
}

test.describe('Booking rules on screen (#480 #693 #694)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `booking-rules-${run}`;
  let host: TestUser;
  let guest: TestUser;
  let studioId = '';
  let listingId = '';
  let sessionId = '';
  const contexts: BrowserContext[] = [];

  async function openAs(browser: Browser, user: TestUser): Promise<Page> {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    contexts.push(context);
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(user.session) },
    );
    return context.newPage();
  }

  test.beforeAll(async () => {
    host = await createUser(admin, 'host', 'Mint Host');
    guest = await createUser(admin, 'guest', 'Somchai Guest');
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Rules Studio ${run}`,
        bio: 'E2E studio for Booking rules',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio)
      throw new Error(`studio: ${studioError?.message}`);
    studioId = studio.id;
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Rules Class ${run}`,
        tagline: 'Free class',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        price: 0,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'free_24h',
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id;
    const start = Date.now() + 5 * 86_400_000;
    const { data: session, error } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(start + 2 * 3_600_000).toISOString(),
        capacity: 4,
      })
      .select('id')
      .single();
    if (error || !session) throw new Error(`session: ${error?.message}`);
    sessionId = session.id;
  });

  test.afterAll(async () => {
    for (const context of contexts) await context.close().catch(() => {});
    if (studioId)
      await admin.from('bookings').delete().eq('studio_id', studioId);
    if (listingId) {
      await admin.from('sessions').delete().eq('listing_id', listingId);
      await admin.from('listings').delete().eq('id', listingId);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const user of [host, guest]) {
      if (user) await admin.auth.admin.deleteUser(user.id);
    }
  });

  test('a Host sees that their own Listing cannot be booked', async ({
    browser,
  }) => {
    const page = await openAs(browser, host);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(`/listings/${slug}`);
    const upcoming = page.getByRole('region', { name: 'Upcoming sessions' });
    await expect(page.getByText('This is your listing')).toBeVisible();
    await expect(upcoming).toBeVisible();
    await expect(upcoming.getByRole('link')).toHaveCount(0);

    for (const step of ['book', 'review', 'pay']) {
      await page.goto(`/listings/${slug}/${step}?sessionId=${sessionId}`);
      await expect(
        page.getByRole('heading', { name: 'This is your listing' }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'MANAGE LISTING' }),
      ).toBeVisible();
      await expect(page.locator('input[type="file"]')).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Back to the listing' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}$`));
    expect(errors).toEqual([]);
  });

  test('a lost answer and a refusal both show the Guest what happened', async ({
    browser,
  }) => {
    const page = await openAs(browser, guest);
    const review = `/listings/${slug}/review?sessionId=${sessionId}`;
    const confirm = page.getByRole('button', { name: 'CONFIRM FREE BOOKING' });
    const rpc = '**/rest/v1/rpc/create_free_booking';

    // The server books, and the answer never arrives
    await page.route(rpc, async (route) => {
      await route.fetch();
      await route.abort('connectionfailed');
    });
    await page.goto(review);
    await confirm.click();
    await expect(page.getByRole('alert')).toBeInViewport();
    await page.unroute(rpc);
    await confirm.click();
    await expect(page).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    const { count } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('session_id', sessionId);
    expect(count).toBe(1);

    await page.goto(`${review}&adults=2`);
    await confirm.click();
    await expect(
      page.getByRole('alert').getByRole('link', { name: 'View my bookings' }),
    ).toBeInViewport();
  });
});
