import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;
const DAY_MS = 24 * 60 * 60 * 1000;
const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

// Headless Chromium has no push service, so the page gets a fake one. The Worker still sees real keys and a known push host.
async function installFakePushService(page: Page) {
  await page.context().addInitScript(() => {
    const KEY = 'e2e_fake_push';
    const b64 = (n: number) =>
      btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replaceAll('=', '');
    const make = (data: {
      endpoint: string;
      p256dh: string;
      auth: string;
    }) => ({
      endpoint: data.endpoint,
      options: { applicationServerKey: null },
      toJSON: () => ({
        endpoint: data.endpoint,
        keys: { p256dh: data.p256dh, auth: data.auth },
      }),
      unsubscribe: async () => {
        localStorage.removeItem(KEY);
        return true;
      },
    });
    // Headless Chromium always answers 'denied', so the permission is faked too: it starts undecided, and the tap grants it.
    const PERM = 'e2e_fake_permission';
    Object.defineProperty(Notification, 'permission', {
      configurable: true,
      get: () => localStorage.getItem(PERM) ?? 'default',
    });
    Notification.requestPermission = async () => {
      localStorage.setItem(PERM, 'granted');
      return 'granted';
    };
    const proto = PushManager.prototype as unknown as Record<string, unknown>;
    proto.getSubscription = async () => {
      const saved = localStorage.getItem(KEY);
      return saved ? make(JSON.parse(saved)) : null;
    };
    proto.subscribe = async () => {
      const data = {
        endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${b64(12)}`,
        p256dh: b64(65),
        auth: b64(16),
      };
      localStorage.setItem(KEY, JSON.stringify(data));
      return make(data);
    };
  });
}

test.describe('Push opt-in (#451)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  let hostId = '';
  let guestId = '';
  let studioId = '';
  let listingId = '';
  let listingSlug = '';
  let sessionId = '';
  let guestLogin = { email: '', password: '' };
  let hostLogin = { email: '', password: '' };

  let userCount = 0;
  async function createUser(role: 'host' | 'guest') {
    const email = `e2e-push-${role}-${token}-${userCount++}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Push ${role}` },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create ${role}: ${error?.message}`);
    }
    await admin
      .from('profiles')
      .update({ display_name: `Push ${role}`, onboarding_completed: true })
      .eq('id', data.user.id);
    return { id: data.user.id, email, password };
  }

  const savedRows = async () => {
    const { data } = await admin
      .from('push_subscriptions')
      .select('endpoint, user_id')
      .eq('user_id', guestId);
    return data ?? [];
  };

  test.beforeAll(async () => {
    const host = await createUser('host');
    hostId = host.id;
    hostLogin = { email: host.email, password: host.password };

    const { data: studio } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Push Studio ${token}`,
        bio: 'Studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'unverified',
      })
      .select('id')
      .single();
    studioId = studio?.id as string;
    listingSlug = `push-free-${token}`;
    const { data: listing } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: `Push Free ${token}`,
        tagline: 'A free workshop.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 0,
        status: 'published',
      })
      .select('id')
      .single();
    listingId = listing?.id as string;
    const startsAt = new Date(Date.now() + 3 * DAY_MS);
    const { data: session } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + 2 * 3600_000).toISOString(),
        capacity: 8,
      })
      .select('id')
      .single();
    sessionId = session?.id as string;
  });

  // The Worker allows 10 push calls per minute for one User, so each test gets its own Guest
  test.beforeEach(async () => {
    const guest = await createUser('guest');
    guestId = guest.id;
    guestLogin = { email: guest.email, password: guest.password };
  });

  test.afterEach(async () => {
    await admin.from('push_subscriptions').delete().eq('user_id', guestId);
    await admin.from('bookings').delete().eq('guest_user_id', guestId);
    await admin.auth.admin.deleteUser(guestId);
  });

  test.afterAll(async () => {
    if (listingId) {
      await admin.from('bookings').delete().eq('listing_id', listingId);
      await admin.from('sessions').delete().eq('listing_id', listingId);
      await admin.from('listings').delete().eq('id', listingId);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    if (hostId) await admin.auth.admin.deleteUser(hostId);
  });

  // Sign-out revokes the whole Auth session, so each test signs in again
  async function signInGuest(page: Page) {
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data, error } = await anon.auth.signInWithPassword(guestLogin);
    if (error || !data.session) {
      throw new Error(`Failed to sign in guest: ${error?.message}`);
    }
    await installFakePushService(page);
    await page.context().addInitScript(
      ({ key, serialized }) => {
        if (
          !window.localStorage.getItem(key) &&
          !window.localStorage.getItem('e2e_signed_out')
        ) {
          window.localStorage.setItem(key, serialized);
        }
      },
      { key: STORAGE_KEY, serialized: JSON.stringify(data.session) },
    );
  }

  async function bookFree(page: Page) {
    await page.goto(
      `/listings/${encodeURIComponent(listingSlug)}/review?sessionId=${sessionId}&adults=1&youth=0`,
    );
    await page.locator('#booking-guest-name').fill('Nok Push');
    await page.locator('#booking-guest-contact').fill('089-555-0142');
    await page.getByRole('button', { name: 'CONFIRM FREE BOOKING' }).click();
    await expect(page).toHaveURL(/\/booking\/.+\/ticket/);
  }

  const profileSwitch = (page: Page) =>
    page.getByRole('switch', { name: 'Notifications on this device' });

  test('the Profile switch turns push on and off, and the saved row follows', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.goto('/profile');
    const toggle = profileSwitch(page);
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(await savedRows()).toHaveLength(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect.poll(async () => (await savedRows()).length).toBe(1);

    await page.reload();
    await expect(profileSwitch(page)).toHaveAttribute('aria-checked', 'true');

    await profileSwitch(page).click();
    await expect(profileSwitch(page)).toHaveAttribute('aria-checked', 'false');
    await expect.poll(async () => (await savedRows()).length).toBe(0);
  });

  test('the card after a Booking turns push on', async ({ page }) => {
    await signInGuest(page);
    await bookFree(page);
    const card = page.getByRole('region', { name: 'Notifications' });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Turn on notifications' }).click();
    await expect(card).toBeHidden();
    await expect.poll(async () => (await savedRows()).length).toBe(1);
  });

  test('closing the card hides it for 30 days', async ({ page }) => {
    await signInGuest(page);
    await bookFree(page);
    await page
      .getByRole('button', { name: 'Close notifications invite' })
      .click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }),
    ).toBeHidden();
    const closedUntil = await page.evaluate(() =>
      Number(localStorage.getItem('goooodstuff_push_card_closed_until_v1')),
    );
    expect(closedUntil).toBeGreaterThan(Date.now() + 29 * DAY_MS);
    expect(await savedRows()).toHaveLength(0);
  });

  test('the card never shows with the install card', async ({ page }) => {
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
    await expect(
      page.getByRole('region', { name: 'Notifications' }),
    ).toBeHidden();
  });

  test('sign-out removes the saved row and the phone subscription', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.goto('/profile');
    await profileSwitch(page).click();
    await expect.poll(async () => (await savedRows()).length).toBe(1);

    // A reload after sign-out must not put the test session back
    await page.evaluate(() => localStorage.setItem('e2e_signed_out', '1'));
    await page.getByRole('button', { name: /^Sign out/ }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect.poll(async () => (await savedRows()).length).toBe(0);
    expect(
      await page.evaluate(() => localStorage.getItem('e2e_fake_push')),
    ).toBeNull();
  });

  test('sign-out reached through the menu lands on Discover', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.goto('/discover');
    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Navigation menu' });
    await expect(menu.getByRole('button', { name: /sign out/i })).toHaveCount(
      0,
    );
    await menu.getByRole('link', { name: 'My Profile' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole('button', { name: /^Sign Out/i })).toHaveCount(
      0,
    );
    expect(
      await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY),
    ).toBeNull();
  });

  test('sign-out still finishes when the Worker does not answer', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.goto('/profile');
    await profileSwitch(page).click();
    await expect.poll(async () => (await savedRows()).length).toBe(1);

    await page.route('**/api/push/unsubscribe', () => new Promise(() => {}));
    await page.getByRole('button', { name: /^Sign out/ }).click();
    await expect(
      page.getByRole('button', { name: 'Signing out…' }),
    ).toBeDisabled();
    // The Auth session ends after the 2 second wait, although the Worker never answered
    await expect
      .poll(() => page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY), {
        timeout: 8_000,
      })
      .toBeNull();
    // The phone is clean even though the Worker never answered
    expect(
      await page.evaluate(() => localStorage.getItem('e2e_fake_push')),
    ).toBeNull();
  });

  test('cold start: a session that ended while the app was closed drops the phone subscription, and the next User gets none', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.goto('/profile');
    await profileSwitch(page).click();
    await expect.poll(async () => (await savedRows()).length).toBe(1);

    // The Auth session is replaced by another User's while the app is closed
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data } = await anon.auth.signInWithPassword(hostLogin);
    await page.evaluate(
      ({ key, serialized }) => localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(data.session) },
    );
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('e2e_fake_push')))
      .toBeNull();
    const { data: hostRows } = await admin
      .from('push_subscriptions')
      .select('endpoint')
      .eq('user_id', hostId);
    expect(hostRows).toHaveLength(0);
  });

  test('cold start: with the Auth session gone, the phone subscription is dropped', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.goto('/profile');
    await profileSwitch(page).click();
    await expect.poll(async () => (await savedRows()).length).toBe(1);

    await page.evaluate((k) => {
      localStorage.removeItem(k);
      localStorage.setItem('e2e_signed_out', '1');
    }, STORAGE_KEY);
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('e2e_fake_push')))
      .toBeNull();
  });

  test('blocked notifications show how to allow them', async ({ page }) => {
    await signInGuest(page);
    await page.addInitScript(() =>
      localStorage.setItem('e2e_fake_permission', 'denied'),
    );
    await page.goto('/profile');
    await expect(
      page.getByText('Notifications are blocked for this app.'),
    ).toBeVisible();
    await expect(page.getByText(/open your phone settings/i)).toBeVisible();
    await expect(profileSwitch(page)).toBeHidden();
  });

  test('the Notifications page card turns push on, also after another card was closed', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.addInitScript(
      (until) =>
        localStorage.setItem(
          'goooodstuff_push_card_closed_until_v1',
          String(until),
        ),
      Date.now() + 30 * DAY_MS,
    );
    await page.goto('/notifications');
    const card = page.getByRole('region', { name: 'Notifications' });
    await expect(card).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Close notifications invite' }),
    ).toHaveCount(0);
    // No request opens before the tap
    expect(
      await page.evaluate(() => localStorage.getItem('e2e_fake_permission')),
    ).toBeNull();

    // The first save fails, so the card stays and offers another try
    await page.route('**/api/push/subscribe', (route) =>
      route.fulfill({ status: 500, json: {} }),
    );
    const turnOn = card.getByRole('button', { name: 'Turn on notifications' });
    await turnOn.click();
    await expect(card.getByRole('alert')).toBeVisible();
    await page.unroute('**/api/push/subscribe');

    await turnOn.click();
    await expect(card).toBeHidden();
    await expect.poll(async () => (await savedRows()).length).toBe(1);
    await page.goto('/profile');
    await expect(profileSwitch(page)).toHaveAttribute('aria-checked', 'true');
  });

  test('the Notifications page shows how to allow blocked notifications', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.addInitScript(() =>
      localStorage.setItem('e2e_fake_permission', 'denied'),
    );
    await page.goto('/notifications');
    const card = page.getByRole('region', { name: 'Notifications' });
    await expect(card.getByText(/open your phone settings/i)).toBeVisible();
    await expect(card.getByRole('button')).toHaveCount(0);
  });

  test('the Notifications page leads an iPhone browser tab to the install guide', async ({
    page,
  }) => {
    await signInGuest(page);
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'userAgent', {
        get: () =>
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      }),
    );
    await page.goto('/notifications');
    const card = page.getByRole('region', { name: 'Notifications' });
    await expect(
      card.getByRole('button', { name: 'Turn on notifications' }),
    ).toHaveCount(0);
    await card.getByRole('button', { name: 'Show me how' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
