import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BrowserContext, Page } from '@playwright/test';
import th from '../../shared/i18n/locales/th/profile';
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

const IN_USE =
  'This login is already connected to an account. Sign in with it to use that account.';

async function answerFlags(
  context: BrowserContext,
  flags: Record<string, boolean>,
) {
  await context.route('**/api/flags', (route) =>
    route.fulfill({ json: flags }),
  );
}

const BOTH = { 'line-sign-in': true, 'facebook-sign-in': true };

// No real provider: keep the request for the provider URL, and answer with a page of our own
async function fakeProvider(page: Page): Promise<() => URL | null> {
  let asked: URL | null = null;
  await page.route('**/auth/v1/user/identities/authorize**', (route) => {
    asked = new URL(route.request().url());
    return route.fulfill({
      json: { url: 'https://provider.test/authorize' },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.route('https://provider.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Provider</h1>' }),
  );
  return () => asked;
}

async function shot(page: Page, name: string) {
  if (!SCREENSHOT_DIR) return;
  await page
    .locator('[aria-labelledby="sign-in-methods-title"]')
    .evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}.png` });
}

const section = (page: Page) =>
  page.locator('[aria-labelledby="sign-in-methods-title"]');
const row = (page: Page, id: string) =>
  page.getByTestId(`sign-in-method-${id}`);
const connect = (page: Page, name: string) =>
  page.getByRole('button', { name: `Connect ${name}` });

test.describe('Sign-in methods in My Profile (#770)', () => {
  let admin: SupabaseClient;
  const token = crypto.randomBytes(3).toString('hex');
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const userIds: string[] = [];

  async function sql(statement: string) {
    const tx = await openTransaction(statement);
    await tx.commit();
  }

  const addIdentity = (userId: string, provider: string) =>
    sql(
      `insert into auth.identities (provider_id, user_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
       values ('${provider}-${userId}', '${userId}', '${provider}', '{"sub":"${provider}-${userId}"}', now(), now(), now())`,
    );

  // `provider` makes a User as that provider makes one: its identity only, and no email for LINE
  async function createSession(
    role: string,
    provider?: 'custom:line' | 'google',
  ) {
    const email = `e2e-methods-${role}-${token}@goooodstuff.test`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    const id = data.user.id;
    userIds.push(id);
    await admin
      .from('profiles')
      .update({ display_name: 'Mali Guest', onboarding_completed: true })
      .eq('id', id);
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const signedIn = await anon.auth.signInWithPassword({ email, password });
    if (signedIn.error) throw new Error(`signIn: ${signedIn.error.message}`);
    if (provider === 'google') {
      await sql(
        `update auth.identities set provider = 'google', provider_id = 'google-${id}' where user_id = '${id}';
         update auth.users set encrypted_password = null, raw_app_meta_data = '{"provider":"google","providers":["google"]}' where id = '${id}'`,
      );
    } else if (provider) {
      await sql(
        `update auth.identities set provider = '${provider}', provider_id = '${provider}-${id}' where user_id = '${id}';
         update auth.users set email = null, raw_app_meta_data = '{"provider":"${provider}","providers":["${provider}"]}' where id = '${id}';
         update public.profiles set email = null where id = '${id}'`,
      );
    }
    const { data: fresh } = await anon.auth.refreshSession();
    if (!fresh.session) throw new Error('refresh failed');
    return { id, email, session: fresh.session };
  }

  async function openProfile(page: Page, session: unknown) {
    await page.goto('/discover');
    await page.evaluate(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: STORAGE_KEY, value: JSON.stringify(session) },
    );
    await page.goto('/profile');
  }

  // Stands in for the tap on Connect that left for the provider
  const startConnect = (page: Page, userId: string) =>
    page.evaluate(
      (value) =>
        window.sessionStorage.setItem('goooodstuff_pending_connect_v1', value),
      JSON.stringify({ userId, provider: 'line', at: Date.now() }),
    );

  test.beforeAll(() => {
    admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  });

  test.afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  test('lists each method under Contact details, by the flags', async ({
    page,
    context,
  }) => {
    await answerFlags(context, BOTH);
    const user = await createSession('list');
    await openProfile(page, user.session);
    await expect(row(page, 'email')).toContainText('Connected');
    await expect(row(page, 'email')).toContainText(user.email);
    await expect(section(page).locator('li')).toContainText([
      'LINE',
      'Google',
      'Facebook',
      'Email',
    ]);
    for (const name of ['LINE', 'Google', 'Facebook']) {
      await expect(connect(page, name)).toBeEnabled();
    }
    const contact = await page
      .getByRole('region', { name: 'Contact Details' })
      .boundingBox();
    const methods = await section(page).boundingBox();
    expect(methods!.y).toBeGreaterThan(contact!.y + contact!.height);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await shot(page, 'en-methods');
  });

  test('shows nothing to a Visitor', async ({ page, context }) => {
    await answerFlags(context, BOTH);
    await page.goto('/profile');
    await expect(page.getByText('Contact & Display Name')).toBeVisible();
    await expect(section(page)).toHaveCount(0);
  });

  test('shows nothing while both flags are off', async ({ page, context }) => {
    await answerFlags(context, {});
    const user = await createSession('flags-off');
    const flags = page.waitForResponse('**/api/flags');
    await openProfile(page, user.session);
    await flags;
    await expect(page.getByText('Contact & Display Name')).toBeVisible();
    await expect(section(page)).toHaveCount(0);
  });

  for (const [name, provider] of [
    ['LINE', 'custom:line'],
    ['Google', 'google'],
    ['Facebook', 'facebook'],
  ]) {
    test(`Connect ${name} opens the provider, and Back leaves the section usable`, async ({
      page,
      context,
    }) => {
      await answerFlags(context, BOTH);
      const asked = await fakeProvider(page);
      const user = await createSession(`open-${name.toLowerCase()}`);
      await openProfile(page, user.session);
      await connect(page, name).click();
      await expect(page).toHaveURL('https://provider.test/authorize');
      expect(asked()!.searchParams.get('provider')).toBe(provider);
      expect(asked()!.searchParams.get('redirect_to')).toMatch(/\/profile$/);
      await page.goBack();
      await expect(connect(page, name)).toBeEnabled();
      await expect(section(page).getByRole('alert')).toHaveCount(0);
    });
  }

  test('a success shows a toast and the new state', async ({
    page,
    context,
  }) => {
    await answerFlags(context, BOTH);
    await fakeProvider(page);
    const user = await createSession('success');
    await openProfile(page, user.session);
    await connect(page, 'LINE').click();
    await expect(page).toHaveURL('https://provider.test/authorize');

    // Stands in for the provider and Auth: the identity, then the return with tokens
    await addIdentity(user.id, 'custom:line');
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data } = await anon.auth.signInWithPassword({
      email: user.email,
      password,
    });
    const back = data.session!;
    await page.goto(
      `/profile#access_token=${back.access_token}&refresh_token=${back.refresh_token}&expires_in=3600&token_type=bearer`,
    );
    await expect(page.getByText('LINE connected')).toBeVisible();
    await expect(row(page, 'line')).toContainText('Connected');
    await shot(page, 'en-connected');

    await page.reload();
    await expect(row(page, 'line')).toContainText('Connected');
    await expect(page.getByText('LINE connected')).toHaveCount(0);
  });

  for (const [title, params, text, file] of [
    [
      'a cancelled connect',
      'error=access_denied&error_description=The+user+denied',
      'Connecting was cancelled. You can try again.',
      'en-cancelled',
    ],
    [
      'a login in use',
      'error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked',
      IN_USE,
      'en-in-use',
    ],
  ]) {
    test(`${title} shows in the section once and keeps the session`, async ({
      page,
      context,
    }) => {
      await answerFlags(context, BOTH);
      const user = await createSession(file);
      await openProfile(page, user.session);
      await expect(row(page, 'email')).toBeVisible();
      await startConnect(page, user.id);
      await page.goto(`/profile?${params}#${params}`);
      await expect(section(page).getByRole('alert')).toHaveText(text);
      await expect(page).toHaveURL(/\/profile$/);
      await expect(connect(page, 'LINE')).toBeEnabled();
      await shot(page, file);
      await page.reload();
      await expect(row(page, 'email')).toContainText('Connected');
      await expect(section(page).getByRole('alert')).toHaveCount(0);
    });
  }

  test('a Google User has email connected, without an email identity', async ({
    page,
    context,
  }) => {
    await answerFlags(context, BOTH);
    const user = await createSession('google-only', 'google');
    await openProfile(page, user.session);
    await expect(row(page, 'google')).toContainText('Connected');
    await expect(row(page, 'email')).toContainText('Connected');
    await expect(connect(page, 'Email')).toHaveCount(0);
    await shot(page, 'en-google-user');
  });

  test('an error in a link, with no connect started, is removed unseen', async ({
    page,
    context,
  }) => {
    await answerFlags(context, BOTH);
    const user = await createSession('crafted');
    await openProfile(page, user.session);
    await expect(row(page, 'email')).toBeVisible();
    await page.goto('/profile?error=access_denied#error=access_denied');
    await expect(page).toHaveURL(/\/profile$/);
    await expect(row(page, 'email')).toBeVisible();
    await expect(section(page).getByRole('alert')).toHaveCount(0);
  });

  test('a LINE User with no email adds one from the list', async ({
    page,
    context,
  }) => {
    await answerFlags(context, BOTH);
    const user = await createSession('line-only', 'custom:line');
    await openProfile(page, user.session);
    await expect(row(page, 'line')).toContainText('Connected');
    await shot(page, 'en-line-user');
    await connect(page, 'Email').click();
    await expect(page.locator('#profile-add-email')).toBeFocused();

    await addIdentity(user.id, 'google');
    await page.reload();
    await expect(row(page, 'google')).toContainText('Connected');
  });

  test('a failed read and no connection say what to do', async ({
    page,
    context,
  }) => {
    await answerFlags(context, BOTH);
    const user = await createSession('failed');
    await page.route('**/auth/v1/user', (route) =>
      route.fulfill({ status: 400, json: { msg: 'broken' } }),
    );
    await openProfile(page, user.session);
    await expect(section(page).getByRole('alert')).toContainText(
      'Could not load your sign-in methods.',
    );
    await shot(page, 'en-load-failed');
    await page.unroute('**/auth/v1/user');
    await section(page).getByRole('button', { name: 'Retry' }).click();
    await expect(row(page, 'email')).toContainText('Connected');

    await context.setOffline(true);
    await expect(connect(page, 'LINE')).toBeDisabled();
    await expect(section(page).getByTestId('offline-reason')).toBeVisible();
    await shot(page, 'en-offline');
  });

  test('an in-app browser gets the note in place of Connect Google', async ({
    browser,
  }) => {
    const context = await browser.newContext({ userAgent: LINE_UA });
    await answerFlags(context, BOTH);
    const page = await context.newPage();
    const user = await createSession('in-app');
    await openProfile(page, user.session);
    await expect(row(page, 'google')).toContainText(
      'To use Google, open this page in Safari or Chrome.',
    );
    await expect(connect(page, 'Google')).toHaveCount(0);
    await expect(connect(page, 'LINE')).toBeEnabled();
    await shot(page, 'en-methods-in-app');
    await context.close();
  });

  test('the section is in Thai on a Thai device', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'th-TH' });
    await answerFlags(context, { ...BOTH, 'thai-language': true });
    const page = await context.newPage();
    const user = await createSession('thai');
    await openProfile(page, user.session);
    // The first visit learns that Thai is on; the reload reads it
    await expect(section(page).locator('li')).toHaveCount(4);
    await page.reload();
    await expect(section(page)).toContainText(th.signInMethods.title);
    await expect(row(page, 'email')).toContainText(th.signInMethods.connected);
    await shot(page, 'th-methods');
    const params = 'error=server_error&error_code=identity_already_exists';
    await startConnect(page, user.id);
    await page.goto(`/profile?${params}#${params}`);
    await expect(section(page).getByRole('alert')).toHaveText(
      'ช่องทางเข้าสู่ระบบนี้เชื่อมต่อกับบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบด้วยช่องทางนี้เพื่อใช้บัญชีดังกล่าว',
    );
    await shot(page, 'th-in-use');
    await context.close();
  });
});
