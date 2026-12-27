import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Browser, BrowserContext, Page } from '@playwright/test';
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

// The Vite dev server has no Worker, so the browser's flag answer is given here. The Worker test reads FLAG_OVERRIDES.
async function newPage(browser: Browser, locale: string) {
  const context = await browser.newContext({ locale });
  await context.route('**/api/flags', (route) =>
    route.fulfill({ json: { 'thai-language': true } }),
  );
  return context.newPage();
}

const choice = (page: Page, name: 'English' | 'ไทย') =>
  page.getByRole('button', { name, exact: true });

const htmlLang = (page: Page) => page.locator('html');

test.describe('App Language (#660)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const email = `e2e-language-${crypto.randomBytes(4).toString('hex')}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  let userId = '';

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(error?.message);
    userId = data.user.id;
  });

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  async function signIn(context: BrowserContext) {
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data, error } = await anon.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.session) throw new Error(error?.message);
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(data.session) },
    );
  }

  const savedLanguage = async () => {
    const { data } = await admin
      .from('profiles')
      .select('language')
      .eq('id', userId)
      .single();
    return data?.language;
  };

  test('a switch on My Profile changes the text at once and stays after a reload', async ({
    browser,
  }) => {
    const page = await newPage(browser, 'th-TH');
    await page.goto('/profile');
    await expect(htmlLang(page)).toHaveAttribute('lang', 'th');
    await expect(
      page.getByRole('heading', { name: 'โปรไฟล์ของฉัน' }),
    ).toBeVisible();

    await choice(page, 'English').click();
    await expect(htmlLang(page)).toHaveAttribute('lang', 'en');
    await expect(
      page.getByRole('heading', { name: 'My Profile' }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'My Profile' }),
    ).toBeVisible();

    const renewedAs: string[] = [];
    page.on('response', async (response) => {
      if (!response.url().endsWith('/api/language')) return;
      renewedAs.push((await response.headerValue('set-cookie')) ?? '');
    });
    await choice(page, 'ไทย').click();
    // Only the built app has the Worker that renews the cookie
    if (process.env.E2E_TARGET === 'worker') {
      await expect
        .poll(() => renewedAs.at(-1))
        .toContain('goooodstuff_lang=th; Path=/; Max-Age=31536000');
    }
    await page.getByRole('button', { name: 'เปิดเมนู' }).click();
    // Signed out: the menu row is the way to the switch
    await page
      .getByRole('dialog', { name: 'เมนูนำทาง' })
      .getByRole('navigation', { name: 'เมนูหลัก' })
      .getByRole('link', { name: 'โปรไฟล์ของฉัน' })
      .click();
    await expect(choice(page, 'English')).toBeVisible();
    await page.context().close();
  });

  test('a User who chose Thai sees Thai on a second device', async ({
    browser,
  }) => {
    const first = await newPage(browser, 'en-US');
    await signIn(first.context());
    await first.goto('/profile');
    // The first sign-in saves the language in use
    await expect.poll(savedLanguage).toBe('en');
    await choice(first, 'ไทย').click();
    await expect.poll(savedLanguage).toBe('th');
    await first.context().close();

    const second = await newPage(browser, 'en-US');
    await signIn(second.context());
    await second.goto('/profile');
    await expect(
      second.getByRole('heading', { name: 'โปรไฟล์ของฉัน' }),
    ).toBeVisible();
    await expect(htmlLang(second)).toHaveAttribute('lang', 'th');
    await second.context().close();
  });

  test('the Worker sends a Thai reader a Thai first Discover page', async ({
    browser,
  }) => {
    test.skip(process.env.E2E_TARGET !== 'worker', 'Needs the Worker');
    const page = await newPage(browser, 'th-TH');
    const response = await page.goto('/discover');
    expect(await response?.text()).toContain('<html lang="th">');
    await expect(page.getByRole('button', { name: 'เปิดเมนู' })).toBeVisible();
    await expect(htmlLang(page)).toHaveAttribute('lang', 'th');
    await page.context().close();
  });
});
