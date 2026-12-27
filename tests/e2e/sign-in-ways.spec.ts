import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BrowserContext, Page } from '@playwright/test';
import th from '../../shared/i18n/locales/th/account';
import { openTransaction } from '../integration/helpers/openTransaction';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

const LINE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.1.0';

const WAYS = ['Log in with LINE', /with Google$/, 'Continue with Facebook'];

async function answerFlags(context: BrowserContext, on: boolean) {
  await context.route('**/api/flags', (route) =>
    route.fulfill({
      json: { 'line-sign-in': on, 'facebook-sign-in': on },
    }),
  );
}

// No real provider: keep the URL the page would open, and stay on the page
async function catchAuthorize(page: Page): Promise<() => URL | null> {
  let url: URL | null = null;
  await page.route('**/auth/v1/authorize**', (route) => {
    url = new URL(route.request().url());
    return route.fulfill({ status: 204 });
  });
  return () => url;
}

async function shot(page: Page, name: string) {
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}.png` });
  }
}

const wayButtons = (page: Page) =>
  page.getByRole('button', {
    name: /with (LINE|Google|Facebook)$|ด้วย (LINE|Google|Facebook)$/,
  });

test.describe('Sign-in ways (#756)', () => {
  let admin: SupabaseClient;
  const token = crypto.randomBytes(3).toString('hex');
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const email = (role: string) => `e2e-ways-${role}-${token}@goooodstuff.test`;
  const userIds: string[] = [];
  const slug = `sign-in-ways-${token}`;
  let studioId = '';
  let listingId = '';
  let sessionId = '';

  async function createUser(role: string, onboarded: boolean) {
    const { data, error } = await admin.auth.admin.createUser({
      email: email(role),
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    userIds.push(data.user.id);
    if (onboarded) {
      await admin
        .from('profiles')
        .update({ display_name: 'Nok Guest', onboarding_completed: true })
        .eq('id', data.user.id);
    }
    return data.user.id;
  }

  // A User as LINE makes one: no email, and LINE as the only provider
  async function createLineSession(role: string) {
    const id = await createUser(role, false);
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data, error } = await anon.auth.signInWithPassword({
      email: email(role),
      password,
    });
    if (error || !data.session) throw new Error(`signIn: ${error?.message}`);
    const tx = await openTransaction(
      `update auth.users set email = null, raw_app_meta_data = '{"provider":"custom:line","providers":["custom:line"]}' where id = '${id}';
       update public.profiles set email = null, display_name = 'Mali Line' where id = '${id}'`,
    );
    await tx.commit();
    // The new token carries no email
    const refreshed = await anon.auth.refreshSession();
    if (!refreshed.data.session) {
      throw new Error(`refresh: ${refreshed.error?.message}`);
    }
    expect(refreshed.data.session.user.email).toBeFalsy();
    return { id, session: refreshed.data.session };
  }

  // Stands in for the return from the provider
  async function arriveSignedIn(page: Page, session: unknown, to: string) {
    await page.evaluate(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: STORAGE_KEY, value: JSON.stringify(session) },
    );
    await page.goto(to);
  }

  test.beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
    const hostId = await createUser('host', true);
    const studio = await admin
      .from('studios')
      .insert({ owner_id: hostId, name: `Ways Studio ${token}` })
      .select('id')
      .single();
    if (studio.error) throw new Error(studio.error.message);
    studioId = studio.data.id as string;
    const listing = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Ways Pottery ${token}`,
        tagline: 'Wheel throwing.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 0,
        status: 'published',
      })
      .select('id')
      .single();
    if (listing.error) throw new Error(listing.error.message);
    listingId = listing.data.id as string;
    const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const seeded = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + 3_600_000).toISOString(),
        capacity: 8,
      })
      .select('id')
      .single();
    if (seeded.error) throw new Error(seeded.error.message);
    sessionId = seeded.data.id as string;
  });

  test.afterAll(async () => {
    if (listingId) {
      await admin.from('sessions').delete().eq('listing_id', listingId);
      await admin.from('listings').delete().eq('id', listingId);
    }
    await admin.from('studios').delete().in('owner_id', userIds);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  for (const route of ['/login', '/onboarding', '/onboarding/host']) {
    test(`${route} shows LINE, Google, Facebook, then email`, async ({
      page,
      context,
    }) => {
      await answerFlags(context, true);
      await page.goto(route);
      await expect(wayButtons(page)).toHaveText(WAYS);
      const facebook = await wayButtons(page).last().boundingBox();
      const field = await page.locator('input[type="email"]').boundingBox();
      expect(field!.y).toBeGreaterThan(facebook!.y + facebook!.height);
      await shot(page, `en${route.replaceAll('/', '-')}`);
    });

    test(`${route} shows only Google while the flags are off`, async ({
      page,
      context,
    }) => {
      await answerFlags(context, false);
      await page.goto(route);
      await expect(wayButtons(page)).toHaveText([/with Google$/]);
    });
  }

  test('the buttons are in Thai on a Thai device', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'th-TH' });
    await context.route('**/api/flags', (route) =>
      route.fulfill({
        json: {
          'thai-language': true,
          'line-sign-in': true,
          'facebook-sign-in': true,
        },
      }),
    );
    const page = await context.newPage();
    await page.goto('/login');
    // The first visit learns that Thai is on; the reload reads it
    await expect(wayButtons(page)).toHaveCount(3);
    await page.reload();
    await expect(
      page.getByRole('button', { name: th.providers.line }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: th.providers.facebook }),
    ).toBeVisible();
    await shot(page, 'th-login');
    await page.goto('/onboarding');
    await expect(wayButtons(page)).toHaveCount(3);
    await shot(page, 'th-onboarding');
    await page.goto('/onboarding/host');
    await expect(wayButtons(page)).toHaveCount(3);
    await shot(page, 'th-onboarding-host');
    await context.close();
  });

  for (const [name, provider] of [
    ['Log in with LINE', 'custom:line'],
    ['Continue with Facebook', 'facebook'],
  ]) {
    test(`${name} opens the ${provider} sign-in`, async ({ page, context }) => {
      await answerFlags(context, true);
      const authorize = await catchAuthorize(page);
      await page.goto('/login?redirect=%2Fbookings');
      await page.getByRole('button', { name }).click();
      await expect
        .poll(() => authorize()?.searchParams.get('provider'))
        .toBe(provider);
      expect(authorize()?.searchParams.get('redirect_to')).toContain(
        '/login?redirect=%2Fbookings',
      );
      const busy = name.endsWith('LINE') ? 'LINE' : 'Facebook';
      for (const label of [
        `Redirecting to ${busy}…`,
        /with Google$/,
        busy === 'LINE' ? 'Continue with Facebook' : 'Log in with LINE',
      ]) {
        await expect(page.getByRole('button', { name: label })).toBeDisabled();
      }
    });
  }

  test('an in-app browser gets a note instead of the Google button', async ({
    browser,
  }) => {
    const context = await browser.newContext({ userAgent: LINE_UA });
    await answerFlags(context, true);
    const page = await context.newPage();
    for (const route of ['/login', '/onboarding', '/onboarding/host']) {
      await page.goto(route);
      await expect(
        page.getByText('To use Google, open this page in Safari or Chrome.'),
      ).toBeVisible();
      await expect(wayButtons(page)).toHaveText([WAYS[0], WAYS[2]]);
    }
    await page.goto('/login');
    await expect(wayButtons(page)).toHaveCount(2);
    await shot(page, 'en-in-app');
    await context.close();
  });

  test('a LINE User with another account goes back to it and keeps the Checkout', async ({
    page,
    context,
  }) => {
    await answerFlags(context, true);
    await createUser('returning', true);
    const line = await createLineSession('line-returning');
    const authorize = await catchAuthorize(page);

    await page.goto(
      `/listings/${slug}/review?sessionId=${sessionId}&adults=2&youth=0`,
    );
    await page.locator('#booking-guest-name').fill('Nok Checkout');
    await page.locator('#booking-guest-contact').fill('089-555-0142');
    await page.locator('#booking-guest-note').fill('Vegetarian, please');
    await page.getByRole('button', { name: 'SIGN IN TO BOOK' }).click();
    await page.getByRole('button', { name: 'Log in with LINE' }).click();
    await expect.poll(() => authorize()).not.toBeNull();

    const callback = new URL(authorize()!.searchParams.get('redirect_to')!);
    await arriveSignedIn(
      page,
      line.session,
      `${callback.pathname}${callback.search}`,
    );
    await expect(page).toHaveURL(/\/onboarding\?redirect=/);
    const wayBack = page.getByRole('button', {
      name: 'I already have an account',
    });
    await expect(wayBack).toBeVisible();
    await shot(page, 'en-way-back');

    await wayBack.click();
    await expect(page).toHaveURL(/\/login\?redirect=/);
    await expect(
      page.getByText('Log in the way you used before.', { exact: false }),
    ).toBeVisible();
    await shot(page, 'en-login-hint');
    expect((await admin.auth.admin.getUserById(line.id)).data.user).toBeNull();

    await page.locator('#login-email').fill(email('returning'));
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/review`));
    await expect(page).toHaveURL(new RegExp(`sessionId=${sessionId}`));
    await expect(page.locator('#booking-guest-contact')).toHaveValue(
      '089-555-0142',
    );
    await expect(page.locator('#booking-guest-note')).toHaveValue(
      'Vegetarian, please',
    );
    await expect(page.getByText('2 / 8 max')).toBeVisible();
  });

  test('a refused delete keeps the User signed in and says so', async ({
    page,
    context,
  }) => {
    await answerFlags(context, true);
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await context.route('**/api/account/delete-empty', async (route) => {
      await held;
      await route.fulfill({
        status: 409,
        json: { ok: false, error: 'user_not_empty' },
      });
    });
    const line = await createLineSession('line-refused');
    await page.goto('/discover');
    await arriveSignedIn(page, line.session, '/onboarding');
    await page
      .getByRole('button', { name: 'I already have an account' })
      .click();
    // Nothing leads away while the delete runs
    for (const name of ['CONTINUE', 'Back to previous step']) {
      await expect(page.getByRole('button', { name })).toBeDisabled();
    }
    answer();
    await expect(page.getByRole('alert')).toHaveText(
      'We could not do this now. You can continue with this account.',
    );
    await shot(page, 'en-refused');
    await expect(page).toHaveURL(/\/onboarding/);
    await page.reload();
    await expect(page.locator('#onboarding-name')).toHaveValue('Mali Line');
  });

  test('a User who came from email sees no way back', async ({
    page,
    context,
  }) => {
    await answerFlags(context, true);
    await createUser('email-new', false);
    await page.goto('/login');
    await page.locator('#login-email').fill(email('email-new'));
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page.locator('#onboarding-name')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'I already have an account' }),
    ).toHaveCount(0);
  });

  test('a User with no email finishes Guest Onboarding', async ({
    page,
    context,
  }) => {
    await answerFlags(context, true);
    const line = await createLineSession('line-guest');
    await page.goto('/discover');
    await arriveSignedIn(page, line.session, '/onboarding');
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await page.getByRole('radio', { name: /I'm here to explore/ }).click();
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await page.getByRole('button', { name: /Craft/ }).click();
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await page.getByRole('button', { name: /Anywhere in Bangkok/ }).click();
    await page.getByRole('button', { name: 'FINISH SETUP' }).click();
    await expect(
      page.getByRole('button', { name: 'START EXPLORING' }),
    ).toBeVisible();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from('profiles')
          .select('onboarding_completed, email')
          .eq('id', line.id)
          .single();
        return data;
      })
      .toEqual({ onboarding_completed: true, email: null });
  });

  test('a User with no email finishes Host Onboarding', async ({
    page,
    context,
  }) => {
    await answerFlags(context, true);
    const line = await createLineSession('line-host');
    await page.goto('/discover');
    await arriveSignedIn(page, line.session, '/onboarding');
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await page.getByRole('radio', { name: /I want to host workshops/ }).click();
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await page.locator('input[type="text"]').fill('Mali Studio');
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await page.getByRole('button', { name: /Craft/ }).click();
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await page.locator('#host-address-line1').fill('12 Soi Ari 4');
    await page.locator('#host-address-city').fill('Bangkok');
    await page.locator('#host-address-postal').fill('10400');
    await page.getByRole('button', { name: 'FINISH SETUP' }).click();
    await expect(
      page.getByRole('button', { name: 'CREATE MY WORKSHOP' }),
    ).toBeVisible();
    const { data } = await admin
      .from('studios')
      .select('name')
      .eq('owner_id', line.id);
    expect(data).toEqual([{ name: 'Mali Studio' }]);
  });
});
