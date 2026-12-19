import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { test, expect } from './fixtures';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';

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
const IOS_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

test.describe('Install invite (#448)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  let admin: SupabaseClient;
  let hostId = '';
  let guestId = '';
  let studioId = '';
  let listingId = '';
  let listingSlug = '';
  let sessionId = '';
  let guestSession: unknown = null;

  async function createUser(role: 'host' | 'guest') {
    const email = `e2e-install-${role}-${token}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Install ${role}` },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create ${role}: ${error?.message}`);
    }
    await admin
      .from('profiles')
      .update({ display_name: `Install ${role}`, onboarding_completed: true })
      .eq('id', data.user.id);
    return { id: data.user.id, email, password };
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
    const anon = createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      NODE_CLIENT_OPTIONS,
    );
    const { data: signIn, error: signInError } =
      await anon.auth.signInWithPassword({
        email: guest.email,
        password: guest.password,
      });
    if (signInError || !signIn.session) {
      throw new Error(`Failed to sign in guest: ${signInError?.message}`);
    }
    guestSession = signIn.session;

    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Install Studio ${token}`,
        bio: 'Studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'unverified',
      })
      .select('id')
      .single();
    if (studioError || !studio) {
      throw new Error(`Failed to seed studio: ${studioError?.message}`);
    }
    studioId = studio.id as string;

    listingSlug = `install-free-${token}`;
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: `Install Free ${token}`,
        tagline: 'A free workshop.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 0,
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing) {
      throw new Error(`Failed to seed listing: ${listingError?.message}`);
    }
    listingId = listing.id as string;

    const startsAt = new Date(Date.now() + 3 * DAY_MS);
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + 2 * 3600_000).toISOString(),
        capacity: 8,
      })
      .select('id')
      .single();
    if (sessionError || !session) {
      throw new Error(`Failed to seed session: ${sessionError?.message}`);
    }
    sessionId = session.id as string;
  });

  test.afterAll(async () => {
    if (listingId) {
      await admin.from('bookings').delete().eq('listing_id', listingId);
      await admin.from('sessions').delete().eq('listing_id', listingId);
      await admin.from('listings').delete().eq('id', listingId);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of [guestId, hostId]) {
      if (id) await admin.auth.admin.deleteUser(id);
    }
  });

  async function signInGuest(page: Page) {
    await page.context().addInitScript(
      ({ key, serialized }) => {
        if (!window.localStorage.getItem(key)) {
          window.localStorage.setItem(key, serialized);
        }
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
  }

  async function bookFree(page: Page) {
    await page.goto(
      `/listings/${encodeURIComponent(listingSlug)}/review?sessionId=${sessionId}&adults=1&youth=0`,
    );
    await page.locator('#booking-guest-name').fill('Nok Install');
    await page.locator('#booking-guest-contact').fill('089-555-0142');
    await page.getByRole('button', { name: 'CONFIRM FREE BOOKING' }).click();
    await expect(page).toHaveURL(/\/booking\/.+\/ticket/);
  }

  const fireInstallEvent = (page: Page) =>
    page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      Object.assign(e, {
        prompt: () => {
          (window as unknown as { __prompted: boolean }).__prompted = true;
          return Promise.resolve();
        },
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(e);
    });

  test('Chromium: the card after a Booking opens the system dialog, and closing hides it', async ({
    page,
  }) => {
    await signInGuest(page);
    await bookFree(page);
    await fireInstallEvent(page);
    const card = page.getByRole('region', { name: 'Install app' });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Install app' }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __prompted?: boolean }).__prompted,
        ),
      )
      .toBe(true);
    await expect(card).toBeHidden();
  });

  test('the install event that fires before React starts is kept', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.addInitScript(() => {
      window.addEventListener('DOMContentLoaded', () => {
        const e = new Event('beforeinstallprompt', { cancelable: true });
        Object.assign(e, {
          prompt: () => Promise.resolve(),
          userChoice: Promise.resolve({ outcome: 'dismissed' }),
        });
        window.dispatchEvent(e);
      });
    });
    await bookFree(page);
    await expect(
      page.getByRole('region', { name: 'Install app' }),
    ).toBeVisible();
  });

  test('closing the card hides it, the drawer item stays', async ({ page }) => {
    await signInGuest(page);
    await bookFree(page);
    await fireInstallEvent(page);
    await page.getByRole('button', { name: 'Close install invite' }).click();
    await expect(
      page.getByRole('region', { name: 'Install app' }),
    ).toBeHidden();
    const closedUntil = await page.evaluate(() =>
      Number(localStorage.getItem('goooodstuff_install_closed_until_v1')),
    );
    expect(closedUntil).toBeGreaterThan(Date.now() + 29 * DAY_MS);
    await page.goto('/discover');
    await fireInstallEvent(page);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(
      page.getByRole('button', { name: 'Install app' }),
    ).toBeVisible();
  });

  test('no card in the Installed App', async ({ page }) => {
    await signInGuest(page);
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (q: string) =>
        q.includes('display-mode: standalone')
          ? ({
              matches: true,
              media: q,
              addEventListener() {},
              removeEventListener() {},
            } as unknown as MediaQueryList)
          : original(q);
    });
    await bookFree(page);
    await fireInstallEvent(page);
    await expect(page.getByRole('heading', { name: /going/i })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Install app' }),
    ).toBeHidden();
  });

  test.describe('LINE in-app browser', () => {
    test.use({ userAgent: IOS_SAFARI + ' Line/14.5.0' });

    test('the sheet explains how to open the page in a browser', async ({
      page,
    }) => {
      await signInGuest(page);
      await bookFree(page);
      await page
        .getByRole('region', { name: 'Install app' })
        .getByRole('button', { name: 'Install app' })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText('Open in Safari');
      await expect(
        dialog.getByRole('button', { name: /copy link/i }),
      ).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    });
  });

  test('the card does not return after a reload', async ({ page }) => {
    await signInGuest(page);
    await bookFree(page);
    await fireInstallEvent(page);
    await expect(
      page.getByRole('region', { name: 'Install app' }),
    ).toBeVisible();
    await page.reload();
    await fireInstallEvent(page);
    await expect(page.getByRole('heading', { name: /going/i })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Install app' }),
    ).toBeHidden();
  });

  test.describe('iOS Safari', () => {
    test.use({ userAgent: IOS_SAFARI });

    test('the guide sheet traps focus, closes with Escape and has text steps', async ({
      page,
    }) => {
      await signInGuest(page);
      await bookFree(page);
      await page
        .getByRole('region', { name: 'Install app' })
        .getByRole('button', { name: 'Install app' })
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const steps = dialog.getByRole('listitem');
      await expect(steps).toHaveCount(3);
      await expect(steps.nth(0)).toContainText('Tap Share');
      await expect(steps.nth(1)).toContainText('Tap Add to Home Screen');
      await expect(steps.nth(2)).toContainText('Tap Add at the top right');
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab');
        await expect(
          page.locator('[role="dialog"] :focus, [role="dialog"]:focus'),
        ).toHaveCount(1);
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
    });
  });
});
