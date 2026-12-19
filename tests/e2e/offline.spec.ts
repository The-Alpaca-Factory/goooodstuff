import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BrowserContext, Page } from '@playwright/test';
import { test, expect } from './fixtures';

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
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;
const DAY_MS = 24 * 60 * 60 * 1000;

const PLAIN_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('Offline detection and states (#446)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  let admin: SupabaseClient;
  let hostId = '';
  let guestId = '';
  let studioId = '';
  let guestSession: unknown = null;
  const listingIds: string[] = [];
  const freeSlug = `offline-free-${token}`;
  const paidSlug = `offline-paid-${token}`;
  let freeSessionId = '';
  let paidSessionId = '';

  async function createUser(role: 'host' | 'guest') {
    const email = `e2e-offline-${role}-${token}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Offline ${role}` },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create ${role}: ${error?.message}`);
    }
    await admin
      .from('profiles')
      .update({ display_name: `Offline ${role}`, onboarding_completed: true })
      .eq('id', data.user.id);
    return { id: data.user.id, email, password };
  }

  async function seedListing(slug: string, price: number, title: string) {
    const { data: listing, error } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title,
        tagline: 'Offline test listing.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price,
        status: 'published',
        ...(price > 0
          ? {
              promptpay_qr_url: 'http://127.0.0.1:1/promptpay-qr.png',
              promptpay_account_name: 'Offline Studio',
              promptpay_id: '0812345678',
              promptpay_target_type: 'phone',
              promptpay_target: '0812345678',
            }
          : {}),
      })
      .select('id')
      .single();
    if (error || !listing) {
      throw new Error(`Failed to seed listing: ${error?.message}`);
    }
    listingIds.push(listing.id as string);
    const startsAt = new Date(Date.now() + 3 * DAY_MS);
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .insert({
        listing_id: listing.id,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(
          startsAt.getTime() + 2 * 60 * 60 * 1000,
        ).toISOString(),
        capacity: 8,
      })
      .select('id')
      .single();
    if (sessionError || !session) {
      throw new Error(`Failed to seed session: ${sessionError?.message}`);
    }
    return session.id as string;
  }

  test.beforeAll(async () => {
    admin = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      CLIENT_OPTIONS,
    );
    const host = await createUser('host');
    const guest = await createUser('guest');
    hostId = host.id;
    guestId = guest.id;
    const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, CLIENT_OPTIONS);
    const { data: signIn, error } = await anon.auth.signInWithPassword({
      email: guest.email,
      password: guest.password,
    });
    if (error || !signIn.session) {
      throw new Error(`Failed to sign in guest: ${error?.message}`);
    }
    guestSession = signIn.session;

    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Offline Studio ${token}`,
        bio: 'Studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio) {
      throw new Error(`Failed to seed studio: ${studioError?.message}`);
    }
    studioId = studio.id as string;
    freeSessionId = await seedListing(freeSlug, 0, `Offline Free ${token}`);
    paidSessionId = await seedListing(paidSlug, 950, `Offline Paid ${token}`);
  });

  test.afterAll(async () => {
    for (const id of listingIds) {
      await admin.from('bookings').delete().eq('listing_id', id);
      await admin.from('sessions').delete().eq('listing_id', id);
      await admin.from('listings').delete().eq('id', id);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of [guestId, hostId]) {
      if (id) await admin.auth.admin.deleteUser(id);
    }
  });

  async function signIn(context: BrowserContext) {
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
  }

  async function expectBannerCoversNoButton(page: Page) {
    const banner = page.getByTestId('connectivity-banner');
    await expect(banner).toHaveAttribute('aria-live', 'polite');
    await expect(banner).toHaveAttribute('role', 'status');
    const box = await banner.boundingBox();
    expect(box).not.toBeNull();
    const buttons = await page.getByRole('button').all();
    for (const button of buttons) {
      const b = await button.boundingBox();
      if (!b || !box) continue;
      const overlaps =
        b.x < box.x + box.width &&
        b.x + b.width > box.x &&
        b.y < box.y + box.height &&
        b.y + b.height > box.y;
      expect(
        overlaps,
        `button ${await button.textContent()} under banner`,
      ).toBe(false);
    }
  }

  test('goes offline, shows the banner within 2 seconds, keeps data, and loads fresh data on reconnect', async ({
    page,
    context,
  }) => {
    await page.goto(`/listings/${freeSlug}`);
    await expect(
      page.getByRole('heading', { name: `Offline Free ${token}` }),
    ).toBeVisible();

    await context.setOffline(true);
    await expect(page.getByTestId('connectivity-banner')).toContainText(
      "You're offline",
      { timeout: 2_000 },
    );
    // Data already on the screen stays
    await expect(
      page.getByRole('heading', { name: `Offline Free ${token}` }),
    ).toBeVisible();
    await expectBannerCoversNoButton(page);

    const freshTitle = `Offline Fresh ${token}`;
    await admin
      .from('listings')
      .update({ title: freshTitle })
      .eq('slug', freeSlug);
    await expect(page.getByText(freshTitle)).toHaveCount(0);

    await context.setOffline(false);
    await expect(page.getByTestId('connectivity-banner')).toContainText(
      'Back online',
    );
    await expect(page.getByRole('heading', { name: freshTitle })).toBeVisible();
    await expect(page.getByTestId('connectivity-banner')).toHaveText('', {
      timeout: 6_000,
    });
  });

  test('a page never visited before shows the offline screen and loads itself after reconnect', async ({
    page,
    context,
  }) => {
    await page.goto('/discover');
    await expect(page.getByTestId('connectivity-banner')).toBeAttached();
    await context.setOffline(true);
    await expect(page.getByTestId('connectivity-banner')).toContainText(
      "You're offline",
    );
    await page.evaluate((slug) => {
      window.history.pushState({}, '', `/listings/${slug}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, freeSlug);
    await expect(page.getByTestId('offline-screen')).toBeVisible();

    await context.setOffline(false);
    await expect(
      page.getByRole('heading', { name: /Offline (Free|Fresh)/ }),
    ).toBeVisible();
  });

  test('a lost answer to the create-booking call ends with exactly one Booking', async ({
    page,
    context,
  }) => {
    await signIn(context);
    let dropped = false;
    await page.route('**/rest/v1/rpc/create_free_booking', async (route) => {
      if (route.request().method() !== 'POST' || dropped) {
        await route.continue();
        return;
      }
      dropped = true;
      await route.fetch();
      await route.abort('failed');
    });
    await page.goto(
      `/listings/${freeSlug}/review?sessionId=${freeSessionId}&adults=1&youth=0`,
    );
    await page.locator('#booking-guest-contact').fill('089-555-0142');
    await page.getByRole('button', { name: 'CONFIRM FREE BOOKING' }).click();
    await expect(page.getByText(/We lost the connection/)).toBeVisible();
    expect(dropped).toBe(true);

    await page.getByRole('button', { name: 'CONFIRM FREE BOOKING' }).click();
    await expect(page).toHaveURL(/\/booking\/[^/]+\/ticket$/);

    const { data } = await admin
      .from('bookings')
      .select('id')
      .eq('guest_user_id', guestId)
      .eq('session_id', freeSessionId);
    expect(data).toHaveLength(1);
  });

  test('going offline during the slip upload keeps the slip and pauses the submit', async ({
    page,
    context,
  }) => {
    await signIn(context);
    await page.goto(
      `/listings/${paidSlug}/pay?sessionId=${paidSessionId}&adults=1`,
    );
    await page
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: 'my-slip.png',
        mimeType: 'image/png',
        buffer: PLAIN_PNG,
      });
    const submit = page.getByRole('button', { name: /SUBMIT TRANSFER SLIP/i });
    // With Slip Check on, a slip without a bank QR asks first; sending anyway enables the submit
    const sendAnyway = page.getByRole('button', {
      name: 'Send to host anyway',
    });
    // The gate runs after the slip is read, so the notice may appear late
    await expect(async () => {
      if (await sendAnyway.isVisible()) await sendAnyway.click();
      await expect(submit).toBeEnabled({ timeout: 1_000 });
    }).toPass({ timeout: 20_000 });

    await context.setOffline(true);
    await expect(submit).toBeDisabled();
    await expect(page.getByTestId('offline-reason')).toContainText(
      'send your Transfer Slip',
    );
    await expect(page.getByText(/my-slip/)).toBeVisible();
    await expectBannerCoversNoButton(page);

    await context.setOffline(false);
    await expect(submit).toBeEnabled();
    await expect(page.getByText(/my-slip/)).toBeVisible();
  });
});
