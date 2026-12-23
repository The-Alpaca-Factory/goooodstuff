import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PNG } from 'pngjs';
import { type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  createClient,
  type Session as SupabaseSession,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { test, expect } from './fixtures';
import { signedLinkTo } from './qrLinks';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';
const NOTICE = 'The Host changed their QR. Have you already paid?';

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
  const email = `e2e-qr-${label}-${token}@goooodstuff.test`;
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

// Two pictures that look different; neither needs to be a readable QR
function picture(seed: number): Buffer {
  const cells = 21;
  const cell = 10;
  const png = new PNG({ width: cells * cell, height: cells * cell });
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const col = Math.floor(x / cell);
      const row = Math.floor(y / cell);
      const dark = (row * seed + col * 13 + row * col) % (seed % 5) === 0;
      const at = (y * png.width + x) * 4;
      png.data.fill(dark ? 20 : 255, at, at + 3);
      png.data[at + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

test.describe('The Host changes the PromptPay QR during checkout (#610)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `qr-change-${run}`;
  let host: TestUser;
  let guest: TestUser;
  let studioId = '';
  let listingId = '';
  const qrPaths: string[] = [];
  const contexts: BrowserContext[] = [];
  const errors: string[] = [];
  let oldQr: ReturnType<typeof qrColumns>;
  let newQr: ReturnType<typeof qrColumns>;

  function qrColumns(url: string, phone: string) {
    return {
      promptpay_qr_url: url,
      promptpay_account_name: `Clay Studio ${phone.slice(-4)}`,
      promptpay_id: phone,
      promptpay_target_type: 'phone',
      promptpay_target: phone,
    };
  }

  async function uploadQr(seed: number): Promise<string> {
    const objectPath = `${host.id}/qr-${run}-${seed}.png`;
    const bucket = admin.storage.from('promptpay-qrs-private');
    const { error } = await bucket.upload(objectPath, picture(seed), {
      contentType: 'image/png',
    });
    if (error) throw new Error(`upload QR: ${error.message}`);
    qrPaths.push(objectPath);
    return bucket.getPublicUrl(objectPath).data.publicUrl;
  }

  async function hostSetsQr(columns: ReturnType<typeof qrColumns>) {
    const { error } = await host.client
      .from('listings')
      .update(columns)
      .eq('id', listingId);
    expect(error).toBeNull();
  }

  async function addSession(day: number): Promise<string> {
    const start = new Date(Date.now() + day * 86_400_000);
    const { data, error } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
        capacity: 4,
        status: 'open',
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`session: ${error?.message}`);
    return data.id;
  }

  async function openAs(browser: Browser, user: TestUser): Promise<Page> {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    contexts.push(context);
    await context.route('**/api/flags', (route) =>
      route.fulfill({ json: { 'slip-check': false } }),
    );
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(user.session) },
    );
    const page = await context.newPage();
    page.on('console', (msg) => {
      // The local PostgREST rejects the apikey query parameter of the preload fetch with a 400
      const local = msg.location().url.includes('apikey=');
      if (msg.type() === 'error' && !local) errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    return page;
  }

  const qrImage = (page: Page) =>
    page.locator('img[alt^="Static PromptPay QR"]');
  const slipPreview = (page: Page) =>
    page.locator('img[alt="Uploaded Transfer Slip preview"]');
  const submit = (page: Page) =>
    page.getByRole('button', { name: /SUBMIT TRANSFER SLIP/ });

  async function openPayWithSlip(page: Page, sessionId: string) {
    await page.goto(`/listings/${slug}/pay?sessionId=${sessionId}&adults=1`);
    await expect(qrImage(page)).toHaveAttribute(
      'src',
      signedLinkTo(oldQr.promptpay_qr_url),
    );
    await page
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: 'slip.png',
        mimeType: 'image/png',
        buffer: picture(11),
      });
    await expect(slipPreview(page)).toBeVisible();
  }

  async function bookingOf(sessionId: string) {
    const { data, error } = await admin
      .from('bookings')
      .select('paid_to_previous_qr')
      .eq('session_id', sessionId)
      .single();
    expect(error).toBeNull();
    return data;
  }

  async function screenshot(page: Page, name: string) {
    if (!SCREENSHOT_DIR) return;
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
  }

  test.beforeAll(async () => {
    host = await createUser(admin, 'host', 'Mint Host');
    guest = await createUser(admin, 'guest', 'Somchai Guest');
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `QR Change Studio ${run}`,
        bio: 'E2E studio for a QR change',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio)
      throw new Error(`studio: ${studioError?.message}`);
    studioId = studio.id;

    oldQr = qrColumns(await uploadQr(7), '0811111111');
    newQr = qrColumns(await uploadQr(9), '0822222222');
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `QR Change Class ${run}`,
        tagline: 'Pay by PromptPay',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'free_24h',
        status: 'published',
        ...oldQr,
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id;
  });

  test.beforeEach(async () => {
    await hostSetsQr(oldQr);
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
    if (qrPaths.length)
      await admin.storage.from('promptpay-qrs-private').remove(qrPaths);
    for (const user of [host, guest]) {
      if (user) await admin.auth.admin.deleteUser(user.id);
    }
  });

  test('books with the old QR, and the Host sees it was a previous one', async ({
    browser,
  }) => {
    const sessionId = await addSession(5);
    const guestPage = await openAs(browser, guest);
    await openPayWithSlip(guestPage, sessionId);

    await hostSetsQr(newQr);
    await submit(guestPage).click();

    await expect(guestPage).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    expect((await bookingOf(sessionId))?.paid_to_previous_qr).toBe(true);
    const hostPage = await openAs(browser, host);
    await hostPage.goto(`/host/${slug}/guests`);
    const row = hostPage
      .locator('article')
      .filter({ hasText: 'Somchai Guest' })
      .first();
    await expect(row.getByText('Paid to your previous QR')).toBeVisible();
    await screenshot(hostPage, 'host-previous-qr.png');
    expect(errors).toEqual([]);
  });

  test('asks the Guest after a refresh, and works with the keyboard', async ({
    browser,
  }) => {
    const sessionId = await addSession(6);
    const page = await openAs(browser, guest);
    // The page refreshes the Listing after a refused Booking; refuse the first one
    await page.route(
      '**/rest/v1/rpc/create_paid_booking*',
      (route) =>
        route.fulfill({
          status: 400,
          json: { message: 'Please try again.', code: '22023' },
        }),
      { times: 1 },
    );
    await openPayWithSlip(page, sessionId);
    await screenshot(page, 'before-change.png');

    await hostSetsQr(newQr);
    await submit(page).click();

    const notice = page.getByRole('group', { name: NOTICE });
    await expect(notice).toBeFocused();
    await expect(qrImage(page)).toHaveAttribute(
      'src',
      signedLinkTo(oldQr.promptpay_qr_url),
    );
    await expect(submit(page)).toBeDisabled();
    await expect
      .poll(() =>
        page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll('form > div')]
            .map((el) => el.scrollWidth - el.clientWidth)
            .filter((overflow) => overflow > 0),
        ),
      )
      .toEqual([]);
    await screenshot(page, 'notice.png');

    await page.keyboard.press('Tab');
    await expect(
      notice.getByRole('button', { name: 'Yes, I paid the old QR' }),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      notice.getByRole('button', { name: 'No, show the new QR' }),
    ).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(notice).toHaveCount(0);
    await expect(qrImage(page)).toHaveAttribute(
      'src',
      signedLinkTo(newQr.promptpay_qr_url),
    );
    await expect(
      page.getByRole('region', { name: 'Payment method' }),
    ).toBeFocused();
    await expect(slipPreview(page)).toHaveCount(0);
    await screenshot(page, 'new-qr.png');

    await page
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: 'slip-new.png',
        mimeType: 'image/png',
        buffer: picture(12),
      });
    await submit(page).click();
    await expect(page).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    expect((await bookingOf(sessionId))?.paid_to_previous_qr).toBe(false);
  });
});
