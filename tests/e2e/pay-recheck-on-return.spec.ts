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
const CANNOT_BOOK = 'This order cannot be booked now.';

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
  const email = `e2e-return-${label}-${token}@goooodstuff.test`;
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

test.describe('The Guest returns to the Pay page (#638)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `pay-return-${run}`;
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

  const summaryBar = (page: Page) =>
    page
      .locator('div.bg-secondary')
      .filter({ hasText: 'Pay Return Class' })
      .first();

  async function openPayWithSlip(
    page: Page,
    sessionId: string,
    order = 'adults=1',
  ) {
    await page.goto(`/listings/${slug}/pay?sessionId=${sessionId}&${order}`);
    await expect(qrImage(page)).toHaveAttribute(
      'src',
      signedLinkTo(oldQr.promptpay_qr_url),
    );
    await page
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: 'slip.png',
        mimeType: 'image/png',
        buffer: picture(12),
      });
    await expect(slipPreview(page)).toBeVisible();
  }

  async function screenshot(page: Page, name: string) {
    if (!SCREENSHOT_DIR) return;
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, name),
      animations: 'disabled',
    });
  }

  test.beforeAll(async () => {
    host = await createUser(admin, 'host', 'Mint Host');
    guest = await createUser(admin, 'guest', 'Somchai Guest');
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Pay Return Studio ${run}`,
        bio: 'E2E studio for a return to the Pay page',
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
        title: `Pay Return Class ${run}`,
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

  // Headless Chromium keeps every page visible, so the app switch is played by hand
  const switchAwayAndBack = (page: Page) =>
    page.evaluate(() => {
      for (const state of ['hidden', 'visible']) {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => state,
        });
        document.dispatchEvent(new Event('visibilitychange'));
      }
    });

  async function leaveAndReturn(page: Page) {
    const read = page.waitForResponse((r) =>
      r.url().includes('/rest/v1/listings?'),
    );
    await switchAwayAndBack(page);
    await read;
  }

  async function expectNoHorizontalScroll(page: Page) {
    await expect
      .poll(() =>
        page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll('form > div')]
            .map((el) => el.scrollWidth - el.clientWidth)
            .filter((overflow) => overflow > 0),
        ),
      )
      .toEqual([]);
  }

  test('sees the notice after the Host changed the QR', async ({ browser }) => {
    const sessionId = await addSession(5);
    const page = await openAs(browser, guest);
    await openPayWithSlip(page, sessionId);
    await screenshot(page, 'before-return.png');

    await hostSetsQr(newQr);
    await leaveAndReturn(page);

    const notice = page.getByRole('group', { name: NOTICE });
    await expect(notice).toBeFocused();
    await expect(qrImage(page)).toHaveAttribute(
      'src',
      signedLinkTo(oldQr.promptpay_qr_url),
    );
    await expect(slipPreview(page)).toBeVisible();
    await expect(submit(page)).toBeDisabled();
    await expectNoHorizontalScroll(page);
    await screenshot(page, 'notice-on-return.png');

    // Saved data still loads after a reload
    await page.reload();
    await expect(qrImage(page)).toHaveAttribute(
      'src',
      signedLinkTo(newQr.promptpay_qr_url),
    );
    await expect(page.getByRole('textbox')).toHaveValue('081-234-5678');
    expect(errors).toEqual([]);
  });

  for (const [name, change] of [
    ['is Full', { booked_seats: 4 }],
    ['is Cancelled', { status: 'cancelled' }],
  ] as const) {
    test(`sees that the Session ${name} before paying`, async ({ browser }) => {
      const day = name === 'is Full' ? 6 : 7;
      const sessionId = await addSession(day);
      // Another open Session, which the page must not move the Guest to
      await addSession(day + 10);
      const page = await openAs(browser, guest);
      await openPayWithSlip(page, sessionId);
      const summary = await summaryBar(page).innerText();

      const { error } = await admin
        .from('sessions')
        .update(change)
        .eq('id', sessionId);
      expect(error).toBeNull();
      await leaveAndReturn(page);

      await expect(page.getByText(CANNOT_BOOK)).toBeInViewport();
      await expect(qrImage(page)).toHaveCount(0);
      await expect(submit(page)).toHaveCount(0);
      expect(await summaryBar(page).innerText()).toBe(summary);
      await expectNoHorizontalScroll(page);
      await screenshot(page, `session-${name.slice(3).toLowerCase()}.png`);
      expect(errors).toEqual([]);
    });
  }

  const hostChanges = async (columns: Record<string, unknown>) => {
    const { error } = await admin
      .from('listings')
      .update(columns)
      .eq('id', listingId);
    expect(error).toBeNull();
  };

  test('sees the old and new price', async ({ browser }) => {
    const sessionId = await addSession(8);
    const page = await openAs(browser, guest);
    await openPayWithSlip(page, sessionId);

    await hostChanges({ price: 650 });
    try {
      await leaveAndReturn(page);
      await expect(
        page.getByText('The price changed from ฿500 to ฿650.'),
      ).toBeVisible();
      await expect(submit(page)).toBeEnabled();
      await expect(slipPreview(page)).toBeVisible();
      await expectNoHorizontalScroll(page);
      await screenshot(page, 'price-changed.png');
      expect(errors).toEqual([]);
    } finally {
      await hostChanges({ price: 500 });
    }
  });

  test('cannot send an order the Listing no longer sells', async ({
    browser,
  }) => {
    const sessionId = await addSession(9);
    const pack = (id: string, price: number) => ({
      id,
      name: `Pack ${id.toUpperCase()}`,
      price,
      seatsPerUnit: 1,
    });
    await hostChanges({ pricing_options: [pack('a', 500), pack('b', 700)] });
    try {
      const page = await openAs(browser, guest);
      const options = encodeURIComponent(
        JSON.stringify([
          { id: 'a', quantity: 1 },
          { id: 'b', quantity: 1 },
        ]),
      );
      await openPayWithSlip(page, sessionId, `options=${options}`);

      await hostChanges({ pricing_options: [pack('a', 500)] });
      await leaveAndReturn(page);

      const message = page.getByText('The Host changed the Package Options');
      await expect(message).toBeInViewport();
      await expect(submit(page)).toHaveCount(0);
      await expect(summaryBar(page)).toContainText('1,200');
      await expect(
        page.getByRole('button', { name: 'Change your order' }),
      ).toBeInViewport();
      await expectNoHorizontalScroll(page);
      await screenshot(page, 'package-removed.png');
      expect(errors).toEqual([]);
    } finally {
      await hostChanges({ pricing_options: [] });
    }
  });

  test('recovers the Booking for the last Seat after a lost answer', async ({
    browser,
  }) => {
    const sessionId = await addSession(11);
    const { error } = await admin
      .from('sessions')
      .update({ capacity: 1 })
      .eq('id', sessionId);
    expect(error).toBeNull();
    const page = await openAs(browser, guest);
    await page.route(
      '**/rest/v1/rpc/create_paid_booking*',
      async (route) => {
        await route.fetch();
        await route.abort('failed');
      },
      { times: 1 },
    );
    await openPayWithSlip(page, sessionId);

    await submit(page).click();
    const lost = page.getByText('Tap the button again');
    await expect(lost).toBeVisible();
    await switchAwayAndBack(page);

    await expect(page.getByText(CANNOT_BOOK)).toHaveCount(0);
    await expect(submit(page)).toBeEnabled();
    await lost.scrollIntoViewIfNeeded();
    await screenshot(page, 'lost-answer.png');
    await submit(page).click();

    await expect(page).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    const { count } = await admin
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('session_id', sessionId);
    expect(count).toBe(1);
  });
});
