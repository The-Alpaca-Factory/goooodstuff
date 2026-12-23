import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PNG } from 'pngjs';
import {
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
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
  const email = `e2e-unavailable-${label}-${token}@goooodstuff.test`;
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

test.describe('The order can no longer be booked (#648)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `pay-unavailable-${run}`;
  let host: TestUser;
  let guest: TestUser;
  let studioId = '';
  let listingId = '';
  const qrPaths: string[] = [];
  const contexts: BrowserContext[] = [];
  const errors: string[] = [];
  let oldQr: ReturnType<typeof qrColumns>;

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
        name: `Pay Unavailable Studio ${run}`,
        bio: 'E2E studio for an order that cannot be booked',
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
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Pay Unavailable Class ${run}`,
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

  async function sellOut(sessionId: string) {
    const { error } = await admin
      .from('sessions')
      .update({ booked_seats: 4, status: 'full' })
      .eq('id', sessionId);
    expect(error).toBeNull();
  }

  const title = (page: Page) =>
    page.getByRole('group', { name: 'This session is sold out' });
  const saveQr = (page: Page) => page.getByRole('button', { name: 'Save QR' });

  async function expectUnavailable(page: Page) {
    await expect(title(page)).toBeFocused();
    await expect(title(page)).toBeInViewport({ ratio: 1 });
    await expect(title(page)).toContainText(CANNOT_BOOK);
    await expect(qrImage(page)).toHaveCount(0);
    await expect(saveQr(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy ID' })).toHaveCount(0);
    await expect(
      page.locator('input[aria-label="Choose Transfer Slip image"]'),
    ).toHaveCount(0);
    await expect(submit(page)).toHaveCount(0);
  }

  test('sees the message on return, then chooses another session', async ({
    browser,
  }) => {
    const sessionId = await addSession(5);
    await addSession(15);
    const page = await openAs(browser, guest);
    await openPayWithSlip(page, sessionId);
    await screenshot(page, 'before.png');
    // The Guest is further down the page when they leave
    await slipPreview(page).scrollIntoViewIfNeeded();

    await sellOut(sessionId);
    await leaveAndReturn(page);

    await expectUnavailable(page);
    await expectNoHorizontalScroll(page);
    await screenshot(page, 'sold-out.png');
    // My Bookings, Choose another session, then I already paid
    for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(title(page)).toContainText('0811111111');
    await expect(title(page)).toContainText('Clay Studio 1111');
    await expect(title(page)).toContainText('฿500');
    await expect(qrImage(page)).toHaveCount(0);
    await screenshot(page, 'already-paid.png');

    // The same after a reload
    await page.reload();
    await expectUnavailable(page);

    await page.getByRole('button', { name: 'Choose another session' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/book\\?`));
    await expect(
      page.getByRole('button', { name: 'Back to listing details' }),
    ).toBeVisible();
    await screenshot(page, 'choose-another.png');
    await page.getByRole('button', { name: 'Back to listing details' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}$`));
    expect(errors).toEqual([]);
  });

  test('changes the order for the same day', async ({ browser }) => {
    // An earlier open Session, which the date step would pick on its own
    await addSession(3);
    const sessionId = await addSession(20);
    const pack = (id: string) => ({
      id,
      name: `Pack ${id.toUpperCase()}`,
      price: 500,
      seatsPerUnit: 1,
    });
    const sells = async (packs: unknown[]) => {
      const { error } = await admin
        .from('listings')
        .update({ pricing_options: packs })
        .eq('id', listingId);
      expect(error).toBeNull();
    };
    await sells([pack('a'), pack('b')]);
    try {
      const page = await openAs(browser, guest);
      const options = encodeURIComponent(
        JSON.stringify([
          { id: 'a', quantity: 1 },
          { id: 'b', quantity: 1 },
        ]),
      );
      const start = new Date(Date.now() + 20 * 86_400_000);
      const date = start.toLocaleDateString('en-CA', {
        timeZone: 'Asia/Bangkok',
      });
      await page.goto(
        `/listings/${slug}/pay?sessionId=${sessionId}&date=${date}&options=${options}`,
      );
      await expect(qrImage(page)).toBeVisible();
      await sells([pack('a')]);
      await leaveAndReturn(page);

      await page.getByRole('button', { name: 'Change your order' }).click();
      await expect(page).toHaveURL(new RegExp(`sessionId=${sessionId}`));
      await page.getByRole('button', { name: 'CONTINUE' }).click();
      await expect(page).toHaveURL(/\/review\?/);
      expect(new URL(page.url()).searchParams.get('sessionId')).toBe(sessionId);
      expect(new URL(page.url()).searchParams.get('date')).toBe(date);
      expect(errors).toEqual([]);
    } finally {
      await sells([]);
    }
  });

  test('hides the QR when the Listing is no longer public', async ({
    browser,
  }) => {
    const sessionId = await addSession(4);
    const page = await openAs(browser, guest);
    await openPayWithSlip(page, sessionId);
    const studio = async (status: string) => {
      const { error } = await admin
        .from('studios')
        .update({ verification_status: status })
        .eq('id', studioId);
      expect(error).toBeNull();
    };
    await studio('rejected');
    try {
      await leaveAndReturn(page);
      await expect(
        page.getByRole('group', {
          name: 'This listing is no longer open for bookings',
        }),
      ).toBeInViewport({ ratio: 1 });
      await expect(qrImage(page)).toHaveCount(0);
      await screenshot(page, 'listing-gone.png');
      await page.getByRole('button', { name: 'Back to Discover' }).click();
      await expect(page).toHaveURL(/\/discover$/);
      expect(errors).toEqual([]);
    } finally {
      await studio('approved');
    }
  });

  test('keeps the slip when the Session opens again', async ({ browser }) => {
    const sessionId = await addSession(6);
    const page = await openAs(browser, guest);
    await openPayWithSlip(page, sessionId);
    await sellOut(sessionId);
    await leaveAndReturn(page);
    await expectUnavailable(page);

    await admin
      .from('sessions')
      .update({ booked_seats: 0, status: 'open' })
      .eq('id', sessionId);
    await leaveAndReturn(page);

    await expect(title(page)).toHaveCount(0);
    await expect(qrImage(page)).toBeVisible();
    await expect(slipPreview(page)).toBeVisible();
    await expect(submit(page)).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test('shows the message and saves nothing on Save QR', async ({
    browser,
  }) => {
    const sessionId = await addSession(7);
    const page = await openAs(browser, guest);
    await openPayWithSlip(page, sessionId);
    let downloads = 0;
    page.on('download', () => (downloads += 1));
    await sellOut(sessionId);

    await saveQr(page).click();

    await expectUnavailable(page);
    expect(downloads).toBe(0);
    await screenshot(page, 'save-qr.png');
    expect(errors).toEqual([]);
  });

  test('ends a refused submit in the same message', async ({ browser }) => {
    const sessionId = await addSession(8);
    const page = await openAs(browser, guest);
    await openPayWithSlip(page, sessionId);
    await sellOut(sessionId);

    await submit(page).click();

    await expectUnavailable(page);
    await expect(page.getByText('sold out or no longer open')).toHaveCount(0);
    // The refused request is logged by the browser
    errors.length = 0;
  });

  test('saves and copies after the check in WebKit', async () => {
    // CI installs only Chromium: run `bunx playwright install webkit` to have this one
    test.skip(!fs.existsSync(webkit.executablePath()), 'WebKit not installed');
    const browser = await webkit.launch();
    try {
      const sessionId = await addSession(9);
      const page = await openAs(browser, guest);
      await openPayWithSlip(page, sessionId);
      // A check that takes most of its limit
      await page.route('**/rest/v1/listings?*', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });
      const contact = page.getByRole('textbox');
      // The field refills itself when empty, so paste over a selection
      const pasted = async () => {
        await contact.selectText();
        await contact.press('ControlOrMeta+v');
        return contact.inputValue();
      };

      const download = page.waitForEvent('download');
      await saveQr(page).click();
      await saveQr(page).click();
      await expect(saveQr(page)).toHaveAttribute('aria-busy', 'true');
      expect((await download).suggestedFilename()).toBe(
        `promptpay-${slug}.png`,
      );
      await expect(saveQr(page)).toHaveAttribute('aria-busy', 'false');

      await page.getByRole('button', { name: 'Copy ID' }).click();
      await expect(page.getByText('PromptPay ID copied')).toBeVisible();
      expect(await pasted()).toBe('0811111111');

      // A blocked check leaves the clipboard as it was
      await contact.fill('kept');
      await contact.selectText();
      await contact.press('ControlOrMeta+c');
      await sellOut(sessionId);
      // Longer than the gap that counts as one double tap
      await page.waitForTimeout(600);
      await page.getByRole('button', { name: 'Copy ID' }).click();
      await expectUnavailable(page);
      await page.unrouteAll({ behavior: 'wait' });
      await admin
        .from('sessions')
        .update({ booked_seats: 0, status: 'open' })
        .eq('id', sessionId);
      await leaveAndReturn(page);
      expect(await pasted()).toBe('kept');
    } finally {
      await browser.close();
    }
  });
});
