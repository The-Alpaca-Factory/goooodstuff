import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { type Browser } from '@playwright/test';
import {
  createClient,
  type Session as SupabaseSession,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { test, expect } from './fixtures';
import { referenceOf, signedLinkTo } from './qrLinks';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';

// Static PromptPay QRs of made-up phone numbers
const asset = (name: string) =>
  path.resolve(process.cwd(), 'tests/e2e/assets', name);
const OLD_QR = asset('promptpay-0812345678.png');
const NEW_QR = asset('promptpay-0898765432.png');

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
}

async function createUser(
  admin: SupabaseClient,
  label: string,
): Promise<TestUser> {
  const token = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const email = `e2e-qr-${label}-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `QR ${label}` },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  await admin
    .from('profiles')
    .update({
      display_name: `QR ${label}`,
      onboarding_completed: true,
      contact_phone_or_line: '081-234-5678',
    })
    .eq('id', data.user.id);
  const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
  const { data: signedIn, error: signInError } =
    await anon.auth.signInWithPassword({ email, password });
  if (signInError || !signedIn.session) {
    throw new Error(`signIn: ${signInError?.message}`);
  }
  return { id: data.user.id, session: signedIn.session };
}

async function signedInPage(browser: Browser, user: TestUser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await context.addInitScript(
    ({ key, serialized }) => window.localStorage.setItem(key, serialized),
    { key: STORAGE_KEY, serialized: JSON.stringify(user.session) },
  );
  return { context, page: await context.newPage() };
}

test.describe('Replacing the PromptPay QR of a Published Paid Listing', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `qr-swap-${run}`;
  let host: TestUser;
  let guest: TestUser;
  let studioId = '';
  let listingId = '';
  let sessionId = '';
  let oldQrUrl = '';

  test.beforeAll(async () => {
    host = await createUser(admin, 'host');
    guest = await createUser(admin, 'guest');

    const objectPath = `${host.id}/e2e-${run}.png`;
    const { error: uploadError } = await admin.storage
      .from('promptpay-qrs-private')
      .upload(objectPath, fs.readFileSync(OLD_QR), {
        contentType: 'image/png',
      });
    if (uploadError) throw new Error(`upload: ${uploadError.message}`);
    oldQrUrl = admin.storage
      .from('promptpay-qrs-private')
      .getPublicUrl(objectPath).data.publicUrl;

    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `QR Swap Studio ${run}`,
        bio: 'E2E studio for the QR swap',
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
        title: `QR Swap Class ${run}`,
        tagline: 'Pay by PromptPay',
        category: 'Craft',
        categories: ['Craft'],
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        google_maps_url: 'https://maps.app.goo.gl/e2e-qr-swap',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'non_refundable',
        images: [
          { url: '/icons/icon-192.png', alt: 'Cover' },
          { url: '/icons/icon-192.png', alt: 'Photo 2' },
          { url: '/icons/icon-192.png', alt: 'Photo 3' },
        ],
        about: {
          intro: 'A class.',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptpay_qr_url: oldQrUrl,
        promptpay_account_name: 'QR Swap Studio',
        promptpay_id: '0812345678',
        promptpay_target_type: 'phone',
        promptpay_target: '0812345678',
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id;

    const start = new Date(Date.now() + 5 * 86_400_000);
    start.setUTCHours(4, 0, 0, 0);
    const { data: session, error: sessionError } = await admin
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
    if (sessionError || !session)
      throw new Error(`session: ${sessionError?.message}`);
    sessionId = session.id;
  });

  test.afterAll(async () => {
    if (sessionId) await admin.from('sessions').delete().eq('id', sessionId);
    if (listingId) await admin.from('listings').delete().eq('id', listingId);
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const user of [host, guest]) {
      if (user) await admin.auth.admin.deleteUser(user.id);
    }
  });

  test('the Host confirms the new QR and a Guest then pays it', async ({
    browser,
  }) => {
    const { context, page } = await signedInPage(browser, host);
    const savedQr = async () => {
      const { data } = await admin
        .from('listings')
        .select('promptpay_qr_url, promptpay_target')
        .eq('id', listingId)
        .single();
      return data!;
    };

    await page.goto(`/host/${slug}/edit?step=payment`);
    const preview = page.getByAltText('Uploaded PromptPay QR preview');
    await expect(preview).toHaveAttribute('src', signedLinkTo(oldQrUrl));
    await page
      .locator('input[aria-label="Upload PromptPay QR image"]')
      .setInputFiles(NEW_QR);
    await expect(preview).not.toHaveAttribute('src', signedLinkTo(oldQrUrl));
    const newQrUrl = referenceOf((await preview.getAttribute('src'))!);

    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Change your PromptPay QR?',
    });
    await expect(dialog).toContainText('This QR pays phone 081…678');
    await expect(dialog).toContainText('This QR pays phone 089…432');
    await expect(dialog).toContainText(
      "New Guests will pay this account. Existing Bookings don't change.",
    );
    await expect(dialog).not.toContainText(/0812345678|0898765432/);
    await expect(dialog.getByRole('button', { name: 'CANCEL' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(
      dialog.getByRole('button', { name: 'CONFIRM AND SAVE' }),
    ).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'qr-change-dialog.png'),
      });
    }

    await dialog.getByRole('button', { name: 'CANCEL' }).click();
    await expect(dialog).toBeHidden();
    await expect(preview).toHaveAttribute('src', signedLinkTo(newQrUrl));
    expect(await savedQr()).toEqual({
      promptpay_qr_url: oldQrUrl,
      promptpay_target: '0812345678',
    });

    await page.getByRole('button', { name: 'Save changes' }).click();
    await dialog.getByRole('button', { name: 'CONFIRM AND SAVE' }).click();
    await expect(page).toHaveURL(/\/host$/);
    expect(await savedQr()).toEqual({
      promptpay_qr_url: newQrUrl,
      promptpay_target: '0898765432',
    });
    await context.close();

    const guestView = await signedInPage(browser, guest);
    await guestView.page.goto(
      `/listings/${slug}/pay?sessionId=${sessionId}&adults=1`,
    );
    await expect(guestView.page.getByText('0898765432')).toBeVisible();
    await expect(
      guestView.page.locator('img[alt^="Static PromptPay QR"]'),
    ).toHaveAttribute('src', signedLinkTo(newQrUrl));
    if (SCREENSHOT_DIR) {
      await guestView.page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'qr-change-guest-pay.png'),
      });
    }
    await guestView.context.close();
  });
});
